import type {
  MicMode,
  OnlineSeatSummary,
  OnlineSpectatorSummary,
  RtcSignalPayload,
} from './protocol';

type SeatId = string;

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
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ],
  iceCandidatePoolSize: 2,
};

/**
 * WebRTC P2P Mesh Audio Manager:
 * - Uses single bidirectional audio transceiver per peer + polite/impolite negotiation
 * - Attaches remote <audio> elements into hidden DOM container with playsInline + gesture unlock
 * - Supports OFF, OPEN_MIC (with auto-resumed AudioContext VAD), and PTT modes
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
  private audioContainer: HTMLDivElement | null = null;
  private unlockBound = false;

  constructor(callbacks: VoiceChatCallbacks) {
    this.callbacks = callbacks;
  }

  private readonly handleUserUnlock = () => {
    this.unlockAllPlayback();
  };

  private bindUnlockListeners(): void {
    if (this.unlockBound || typeof window === 'undefined') return;
    this.unlockBound = true;
    window.addEventListener('pointerdown', this.handleUserUnlock, { passive: true });
    window.addEventListener('keydown', this.handleUserUnlock, { passive: true });
  }

  private unbindUnlockListeners(): void {
    if (!this.unlockBound || typeof window === 'undefined') return;
    this.unlockBound = false;
    window.removeEventListener('pointerdown', this.handleUserUnlock);
    window.removeEventListener('keydown', this.handleUserUnlock);
  }

  private ensureAudioContainer(): HTMLDivElement | null {
    if (typeof document === 'undefined' || !document.body) return null;
    if (this.audioContainer && this.audioContainer.isConnected) {
      return this.audioContainer;
    }
    const div = document.createElement('div');
    div.setAttribute('data-ngebok-voice-audio', 'true');
    div.style.display = 'none';
    document.body.appendChild(div);
    this.audioContainer = div;
    return div;
  }

  private removeAudioContainer(): void {
    if (this.audioContainer) {
      this.audioContainer.remove();
      this.audioContainer = null;
    }
  }

  unlockAllPlayback(): void {
    if (this.analyserCtx && this.analyserCtx.state === 'suspended') {
      void this.analyserCtx.resume().catch(() => {});
    }
    for (const peer of this.peers.values()) {
      if (peer.audioEl) {
        peer.audioEl.muted = !this.speakerEnabled;
        if (this.speakerEnabled && peer.audioEl.paused && peer.audioEl.srcObject) {
          void peer.audioEl.play().catch(() => {});
        }
      }
    }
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

  syncPeers(
    myPeerId: SeatId,
    seats: readonly OnlineSeatSummary[],
    spectators: readonly OnlineSpectatorSummary[] = []
  ): void {
    this.mySeatId = myPeerId;

    if (typeof RTCPeerConnection === 'undefined') {
      return;
    }

    const activePeerIds = new Set<SeatId>();
    for (const seat of seats) {
      if (seat.seatId !== myPeerId && !seat.isBot && seat.connected) {
        activePeerIds.add(seat.seatId);
      }
    }
    for (const spec of spectators) {
      if (spec.spectatorId !== myPeerId && spec.connected) {
        activePeerIds.add(spec.spectatorId);
      }
    }

    for (const [peerId] of this.peers.entries()) {
      if (!activePeerIds.has(peerId)) {
        this.closePeer(peerId);
      }
    }

    for (const peerId of activePeerIds) {
      const existing = this.peers.get(peerId);
      if (existing && (existing.pc.connectionState === 'failed' || existing.pc.connectionState === 'closed')) {
        this.closePeer(peerId);
      }
      if (!this.peers.has(peerId)) {
        this.createPeer(peerId, myPeerId < peerId);
      }
    }
  }

  async setMicMode(mode: MicMode): Promise<MicMode> {
    this.bindUnlockListeners();
    this.unlockAllPlayback();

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
    this.unlockAllPlayback();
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
        if (enabled && peer.audioEl.srcObject) {
          void peer.audioEl.play().catch(() => {});
        }
      }
    }
  }

  async handleSignal(fromSeatId: SeatId, signal: RtcSignalPayload): Promise<void> {
    if (!this.mySeatId || fromSeatId === this.mySeatId) return;
    if (typeof RTCPeerConnection === 'undefined') return;

    this.bindUnlockListeners();

    let peer = this.peers.get(fromSeatId);
    if (
      peer &&
      signal.kind === 'offer' &&
      (peer.pc.connectionState === 'disconnected' ||
        peer.pc.connectionState === 'failed' ||
        peer.pc.connectionState === 'closed' ||
        peer.pc.iceConnectionState === 'disconnected' ||
        peer.pc.iceConnectionState === 'failed')
    ) {
      // Peer likely reloaded/reconnected quickly without triggering seat offline; recreate clean connection
      this.closePeer(fromSeatId);
      peer = undefined;
    }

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

        // Ensure answer transceiver stays sendrecv and binds our local mic track if active
        const primaryTransceiver = peer.pc.getTransceivers()[0];
        if (primaryTransceiver) {
          if (primaryTransceiver.direction !== 'sendrecv') {
            primaryTransceiver.direction = 'sendrecv';
          }
          const localTrack = this.localStream?.getAudioTracks()[0] ?? null;
          if (localTrack && primaryTransceiver.sender.track !== localTrack) {
            await primaryTransceiver.sender.replaceTrack(localTrack).catch(() => {});
          }
        }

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
      // Ignore transient signaling race on reconnect
    }
  }

  dispose(): void {
    this.micMode = 'OFF';
    this.pttPressed = false;
    this.isSpeaking = false;
    this.stopVadLoop();
    this.unbindUnlockListeners();
    void this.releaseMicHardware();
    for (const peerId of Array.from(this.peers.keys())) {
      this.closePeer(peerId);
    }
    this.removeAudioContainer();
    this.mySeatId = null;
  }

  private createPeer(peerSeatId: SeatId, isInitiator: boolean): PeerEntry {
    this.bindUnlockListeners();
    const pc = new RTCPeerConnection(RTC_CONFIG);

    // Only initiator adds the initial sendrecv transceiver so SDP stays 1 clean audio m-line
    if (isInitiator) {
      const transceiver = pc.addTransceiver('audio', { direction: 'sendrecv' });
      const localTrack = this.localStream?.getAudioTracks()[0] ?? null;
      if (localTrack) {
        void transceiver.sender.replaceTrack(localTrack).catch(() => {});
      }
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

    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState === 'failed' && isInitiator) {
        void this.initiateOffer(peerSeatId, entry, true);
      }
    };

    pc.ontrack = (event) => {
      const stream = event.streams[0] ?? new MediaStream([event.track]);
      if (typeof document === 'undefined' && typeof Audio === 'undefined') return;

      let audio = entry.audioEl;
      if (!audio) {
        audio = typeof document !== 'undefined' ? document.createElement('audio') : new Audio();
        audio.autoplay = true;
        audio.setAttribute('playsinline', '');
        audio.volume = 1.0;
        const container = this.ensureAudioContainer();
        if (container && audio instanceof HTMLElement) {
          container.appendChild(audio);
        }
        entry.audioEl = audio;
      }

      audio.srcObject = stream;
      audio.muted = !this.speakerEnabled;
      const attemptPlay = () => {
        if (!entry.audioEl || !this.speakerEnabled) return;
        void entry.audioEl.play().catch(() => {});
      };
      event.track.onunmute = attemptPlay;
      attemptPlay();
    };

    this.peers.set(peerSeatId, entry);

    if (isInitiator) {
      void this.initiateOffer(peerSeatId, entry, false);
    }

    return entry;
  }

  private async initiateOffer(
    peerSeatId: SeatId,
    entry: PeerEntry,
    iceRestart = false
  ): Promise<void> {
    if (entry.pc.signalingState !== 'stable') return;
    try {
      entry.makingOffer = true;
      const offer = await entry.pc.createOffer(iceRestart ? { iceRestart: true } : undefined);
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
      entry.audioEl.remove();
      entry.audioEl = null;
    }
    try {
      entry.pc.close();
    } catch {
      // Ignore close errors
    }
  }

  private async ensureMicHardware(): Promise<boolean> {
    if (this.localStream) {
      const liveTrack = this.localStream.getAudioTracks()[0];
      if (liveTrack && liveTrack.readyState === 'live') {
        return true;
      }
      this.localStream = null;
    }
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
        for (const [peerId, peer] of this.peers.entries()) {
          const primary = peer.pc.getTransceivers()[0];
          const sender =
            primary?.sender ??
            peer.pc.getSenders().find((s) => s.track?.kind === 'audio' || s.track === null);
          if (sender) {
            if (primary && primary.direction !== 'sendrecv') {
              primary.direction = 'sendrecv';
            }
            await sender.replaceTrack(track).catch(() => {});
          } else {
            peer.pc.addTrack(track, stream);
            void this.initiateOffer(peerId, peer, false);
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
      const sender =
        peer.pc.getTransceivers()[0]?.sender ??
        peer.pc.getSenders().find((s) => s.track?.kind === 'audio');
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
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
      const source = ctx.createMediaStreamSource(this.localStream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);

      const data = new Uint8Array(analyser.frequencyBinCount);
      this.analyserCtx = ctx;

      this.analyserTimer = window.setInterval(() => {
        if (this.micMode !== 'OPEN_MIC') return;
        if (ctx.state === 'suspended') {
          void ctx.resume().catch(() => {});
        }
        analyser.getByteTimeDomainData(data);
        let sumSq = 0;
        for (let i = 0; i < data.length; i++) {
          const v = (data[i]! - 128) / 128;
          sumSq += v * v;
        }
        const rms = Math.sqrt(sumSq / data.length);
        this.updateSpeaking(rms > 0.015);
      }, 180);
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
