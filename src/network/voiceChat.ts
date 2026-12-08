import type {
  MicMode,
  OnlineSeatSummary,
  RtcSignalPayload,
} from './protocol';

type SeatId = 'p1' | 'p2' | 'p3' | 'p4';

interface PeerEntry {
  pc: RTCPeerConnection;
  audioEl: HTMLAudioElement | null;
  pendingIce: RTCIceCandidateInit[];
  makingOffer: boolean;
  remoteDescSet: boolean;
}

export interface VoiceChatCallbacks {
  sendSignal: (toSeatId: SeatId, signal: RtcSignalPayload) => void;
  onVoiceStateBroadcast: (micMode: MicMode, isSpeaking: boolean) => void;
  onError: (message: string) => void;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

/**
 * WebRTC P2P Mesh Audio Manager:
 * - Zero audio bandwidth hits the Node.js VPS (WS only relays small SDP/ICE JSON)
 * - Supports OFF, OPEN_MIC, and PTT (Push-to-Talk) modes + Speaker mute toggle
 */
export class VoiceChatManager {
  private readonly callbacks: VoiceChatCallbacks;
  private readonly peers = new Map<SeatId, PeerEntry>();
  private mySeatId: SeatId | null = null;
  private micMode: MicMode = 'OFF';
  private speakerEnabled = true;
  private pttPressed = false;
  private isSpeaking = false;
  private localStream: MediaStream | null = null;
  private analyserCtx: AudioContext | null = null;
  private analyserTimer: number | null = null;

  constructor(callbacks: VoiceChatCallbacks) {
    this.callbacks = callbacks;
  }

  getMicMode(): MicMode {
    return this.micMode;
  }

  isSpeakerEnabled(): boolean {
    return this.speakerEnabled;
  }

  isPttPressed(): boolean {
    return this.pttPressed;
  }

  syncPeers(mySeatId: SeatId, seats: readonly OnlineSeatSummary[]): void {
    this.mySeatId = mySeatId;

    if (typeof RTCPeerConnection === 'undefined') {
      return;
    }

    const activePeerIds = new Set<SeatId>();
    for (const seat of seats) {
      if (seat.seatId !== mySeatId && !seat.isBot && seat.connected) {
        activePeerIds.add(seat.seatId);
      }
    }

    // Close connections for peers who left or went offline
    for (const [peerId] of this.peers.entries()) {
      if (!activePeerIds.has(peerId)) {
        this.closePeer(peerId);
      }
    }

    // Ensure connections exist for active human peers
    for (const peerId of activePeerIds) {
      if (!this.peers.has(peerId)) {
        this.createPeer(peerId, mySeatId < peerId);
      }
    }
  }

  async setMicMode(mode: MicMode): Promise<MicMode> {
    if (mode === this.micMode) return this.micMode;

    if (mode === 'OFF') {
      this.micMode = 'OFF';
      this.pttPressed = false;
      await this.releaseMicHardware();
      this.updateSpeaking(false);
      return this.micMode;
    }

    const acquired = await this.ensureMicHardware();
    if (!acquired) {
      this.micMode = 'OFF';
      this.pttPressed = false;
      this.updateSpeaking(false);
      return this.micMode;
    }

    this.micMode = mode;
    if (mode === 'OPEN_MIC') {
      this.pttPressed = false;
      this.setTrackEnabled(true);
      this.startVadLoop();
      this.callbacks.onVoiceStateBroadcast(this.micMode, this.isSpeaking);
    } else {
      // PTT starts muted until user holds the Push-to-Talk button or Spacebar
      this.pttPressed = false;
      this.setTrackEnabled(false);
      this.stopVadLoop();
      this.updateSpeaking(false);
    }

    return this.micMode;
  }

  setPttPressed(pressed: boolean): void {
    if (this.micMode !== 'PTT') return;
    if (this.pttPressed === pressed) return;
    this.pttPressed = pressed;
    this.setTrackEnabled(pressed);
    this.updateSpeaking(pressed);
  }

  setSpeakerEnabled(enabled: boolean): void {
    this.speakerEnabled = enabled;
    for (const peer of this.peers.values()) {
      if (peer.audioEl) {
        peer.audioEl.muted = !enabled;
        if (enabled) {
          peer.audioEl.play().catch(() => {});
        }
      }
    }
  }

  async handleSignal(fromSeatId: SeatId, signal: RtcSignalPayload): Promise<void> {
    if (!this.mySeatId || fromSeatId === this.mySeatId) return;
    if (typeof RTCPeerConnection === 'undefined') return;

    let peer = this.peers.get(fromSeatId);
    if (!peer) {
      peer = this.createPeer(fromSeatId, false);
    }

    try {
      if (signal.kind === 'offer') {
        const polite = this.mySeatId > fromSeatId;
        const collision = peer.makingOffer || peer.pc.signalingState !== 'stable';
        if (collision && !polite) {
          return;
        }
        await peer.pc.setRemoteDescription({ type: 'offer', sdp: signal.sdp });
        peer.remoteDescSet = true;
        await this.flushPendingIce(peer);

        const answer = await peer.pc.createAnswer();
        await peer.pc.setLocalDescription(answer);
        if (peer.pc.localDescription?.sdp) {
          this.callbacks.sendSignal(fromSeatId, {
            kind: 'answer',
            sdp: peer.pc.localDescription.sdp,
          });
        }
      } else if (signal.kind === 'answer') {
        if (peer.pc.signalingState === 'have-local-offer') {
          await peer.pc.setRemoteDescription({ type: 'answer', sdp: signal.sdp });
          peer.remoteDescSet = true;
          await this.flushPendingIce(peer);
        }
      } else if (signal.kind === 'ice') {
        const ice: RTCIceCandidateInit = {
          candidate: signal.candidate,
          sdpMid: signal.sdpMid,
          sdpMLineIndex: signal.sdpMLineIndex,
        };
        if (peer.remoteDescSet) {
          await peer.pc.addIceCandidate(ice);
        } else {
          peer.pendingIce.push(ice);
        }
      }
    } catch {
      // Ignore transient signaling mismatch on reconnect
    }
  }

  dispose(): void {
    this.micMode = 'OFF';
    this.pttPressed = false;
    this.isSpeaking = false;
    this.stopVadLoop();
    void this.releaseMicHardware();
    for (const peerId of Array.from(this.peers.keys())) {
      this.closePeer(peerId);
    }
    this.mySeatId = null;
  }

  private createPeer(peerSeatId: SeatId, isInitiator: boolean): PeerEntry {
    const pc = new RTCPeerConnection(RTC_CONFIG);
    const transceiver = pc.addTransceiver('audio', { direction: 'sendrecv' });

    const localTrack = this.localStream?.getAudioTracks()[0] ?? null;
    if (localTrack) {
      void transceiver.sender.replaceTrack(localTrack).catch(() => {});
    }

    const entry: PeerEntry = {
      pc,
      audioEl: null,
      pendingIce: [],
      makingOffer: false,
      remoteDescSet: false,
    };

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        this.callbacks.sendSignal(peerSeatId, {
          kind: 'ice',
          candidate: event.candidate.candidate,
          sdpMid: event.candidate.sdpMid,
          sdpMLineIndex: event.candidate.sdpMLineIndex,
        });
      }
    };

    pc.ontrack = (event) => {
      const stream = event.streams[0] ?? new MediaStream([event.track]);
      if (typeof Audio === 'undefined') return;
      let audio = entry.audioEl;
      if (!audio) {
        audio = new Audio();
        audio.autoplay = true;
        entry.audioEl = audio;
      }
      audio.srcObject = stream;
      audio.muted = !this.speakerEnabled;
      audio.play().catch(() => {});
    };

    this.peers.set(peerSeatId, entry);

    if (isInitiator) {
      void this.initiateOffer(peerSeatId, entry);
    }

    return entry;
  }

  private async initiateOffer(peerSeatId: SeatId, entry: PeerEntry): Promise<void> {
    try {
      entry.makingOffer = true;
      const offer = await entry.pc.createOffer();
      await entry.pc.setLocalDescription(offer);
      if (entry.pc.localDescription?.sdp) {
        this.callbacks.sendSignal(peerSeatId, {
          kind: 'offer',
          sdp: entry.pc.localDescription.sdp,
        });
      }
    } catch {
      // Ignore offer creation failures
    } finally {
      entry.makingOffer = false;
    }
  }

  private async flushPendingIce(entry: PeerEntry): Promise<void> {
    while (entry.pendingIce.length > 0) {
      const cand = entry.pendingIce.shift()!;
      await entry.pc.addIceCandidate(cand).catch(() => {});
    }
  }

  private closePeer(peerSeatId: SeatId): void {
    const entry = this.peers.get(peerSeatId);
    if (!entry) return;
    this.peers.delete(peerSeatId);
    if (entry.audioEl) {
      entry.audioEl.pause();
      entry.audioEl.srcObject = null;
      entry.audioEl = null;
    }
    try {
      entry.pc.close();
    } catch {
      // Ignore close errors
    }
  }

  private async ensureMicHardware(): Promise<boolean> {
    if (this.localStream) return true;
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      this.callbacks.onError(
        'Mikrofon hanya aktif lewat HTTPS (atau localhost) di browser yang mendukung WebRTC.'
      );
      return false;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
      this.localStream = stream;
      const track = stream.getAudioTracks()[0] ?? null;
      if (track) {
        for (const peer of this.peers.values()) {
          const sender = peer.pc.getSenders().find((s) => s.track?.kind === 'audio' || s.track === null);
          if (sender) {
            await sender.replaceTrack(track).catch(() => {});
          }
        }
      }
      return true;
    } catch {
      this.callbacks.onError(
        'Izin mikrofon ditolak atau perangkat mic tidak ditemukan.'
      );
      return false;
    }
  }

  private async releaseMicHardware(): Promise<void> {
    this.stopVadLoop();
    for (const peer of this.peers.values()) {
      const sender = peer.pc.getSenders().find((s) => s.track?.kind === 'audio');
      if (sender) {
        await sender.replaceTrack(null).catch(() => {});
      }
    }
    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        track.stop();
      }
      this.localStream = null;
    }
  }

  private setTrackEnabled(enabled: boolean): void {
    if (!this.localStream) return;
    for (const track of this.localStream.getAudioTracks()) {
      track.enabled = enabled;
    }
  }

  private startVadLoop(): void {
    this.stopVadLoop();
    if (!this.localStream || typeof AudioContext === 'undefined') return;

    try {
      const ctx = new AudioContext();
      const source = ctx.createMediaStreamSource(this.localStream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);

      const data = new Uint8Array(analyser.frequencyBinCount);
      this.analyserCtx = ctx;

      this.analyserTimer = window.setInterval(() => {
        if (this.micMode !== 'OPEN_MIC') return;
        analyser.getByteTimeDomainData(data);
        let sumSq = 0;
        for (let i = 0; i < data.length; i++) {
          const v = (data[i]! - 128) / 128;
          sumSq += v * v;
        }
        const rms = Math.sqrt(sumSq / data.length);
        this.updateSpeaking(rms > 0.03);
      }, 220);
    } catch {
      // Optional speaking indicator fallback
    }
  }

  private stopVadLoop(): void {
    if (this.analyserTimer !== null) {
      window.clearInterval(this.analyserTimer);
      this.analyserTimer = null;
    }
    if (this.analyserCtx) {
      void this.analyserCtx.close().catch(() => {});
      this.analyserCtx = null;
    }
  }

  private updateSpeaking(speaking: boolean): void {
    if (this.isSpeaking === speaking) return;
    this.isSpeaking = speaking;
    this.callbacks.onVoiceStateBroadcast(this.micMode, this.isSpeaking);
  }
}
