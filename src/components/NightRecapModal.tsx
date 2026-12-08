import { useMemo, useState } from 'react';
import { Award, Check, Copy, Download, X } from 'lucide-react';
import type { NightParticipantStats, NightRecapSummary } from '../network/protocol';

interface NightAward {
  id: string;
  emoji: string;
  title: string;
  winnerName: string;
  statText: string;
  accentHex: string;
}

export function buildNightAwards(recap: NightRecapSummary): NightAward[] {
  const list = recap.participants;
  if (list.length === 0) return [];

  const awards: NightAward[] = [];

  const topWinner = [...list].sort(
    (a, b) => a.totalNetDelta - b.totalNetDelta || b.wins - a.wins
  )[0];
  if (topWinner) {
    awards.push({
      id: 'jawara',
      emoji: '🏆',
      title: 'Jawara Tongkrongan',
      winnerName: topWinner.name,
      statText: `${topWinner.wins}x menang murni · total ${topWinner.totalNetDelta > 0 ? `+${topWinner.totalNetDelta}` : topWinner.totalNetDelta}p`,
      accentHex: '#e0a42b',
    });
  }

  const topBute = [...list].sort((a, b) => b.buteCount - a.buteCount)[0];
  if (topBute && topBute.buteCount > 0) {
    awards.push({
      id: 'raja-bute',
      emoji: '🤡',
      title: 'Raja Bute Malam Ini',
      winnerName: topBute.name,
      statText: `${topBute.buteCount}x kena Bute (+50)`,
      accentHex: '#e05b4f',
    });
  }

  const topTomato = [...list].sort((a, b) => b.tomatoesReceived - a.tomatoesReceived)[0];
  if (topTomato && topTomato.tomatoesReceived > 0) {
    awards.push({
      id: 'sasaran-empuk',
      emoji: '🍅',
      title: 'Sasaran Empuk Tomat',
      winnerName: topTomato.name,
      statText: `Dilempar ${topTomato.tomatoesReceived}x tomat`,
      accentHex: '#ff6b5b',
    });
  }

  const topNyolok = [...list].sort((a, b) => b.layoffsCount - a.layoffsCount)[0];
  if (topNyolok && topNyolok.layoffsCount > 0) {
    awards.push({
      id: 'duta-nyolok',
      emoji: '🔌',
      title: 'Duta Nyolok Sejati',
      winnerName: topNyolok.name,
      statText: `${topNyolok.layoffsCount}x nempel ke seri orang`,
      accentHex: '#5cb88b',
    });
  }

  const topRt = [...list].sort(
    (a, b) => b.rtCount - a.rtCount || b.bottomCount - a.bottomCount || b.totalNetDelta - a.totalNetDelta
  )[0];
  if (topRt && (topRt.rtCount > 0 || topRt.bottomCount > 0 || topRt.totalNetDelta > 0)) {
    awards.push({
      id: 'ketua-rt',
      emoji: '👑',
      title: topRt.rtCount > 0 ? 'Ketua RT Abadi' : 'Tuan Rumah Kocok',
      winnerName: topRt.name,
      statText:
        topRt.rtCount > 0
          ? `${topRt.rtCount}x sah jadi Ketua RT`
          : `${topRt.bottomCount}x juru kunci ronde`,
      accentHex: '#d4a03f',
    });
  }

  return awards;
}

function buildWhatsappText(recap: NightRecapSummary, awards: NightAward[]): string {
  const lines = [
    `🃏 *AIB TONGKRONGAN NGEBOK* (Room ${recap.roomCode} · ${recap.roundsCompleted} Ronde)`,
    '',
  ];
  for (const aw of awards) {
    lines.push(`${aw.emoji} *${aw.title}*: ${aw.winnerName} (${aw.statText})`);
  }
  lines.push('');
  lines.push('📊 *Rekap Akhir:*');
  const sorted = [...recap.participants].sort((a, b) => a.totalNetDelta - b.totalNetDelta);
  for (const p of sorted) {
    lines.push(
      `• ${p.name}: ${p.totalNetDelta > 0 ? `+${p.totalNetDelta}` : p.totalNetDelta}p (${p.wins} menang, ${p.buteCount} bute, ${p.tomatoesReceived}🍅)`
    );
  }
  if (recap.rotationCount > 0) {
    lines.push(`🔄 Total rotasi Kalah Gantian: ${recap.rotationCount}x`);
  }
  return lines.join('\n');
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function downloadNightRecapPng(recap: NightRecapSummary, awards: NightAward[]): void {
  const canvas = document.createElement('canvas');
  const width = 960;
  const sortedRows = [...recap.participants].sort((a, b) => a.totalNetDelta - b.totalNetDelta);
  const height = Math.max(760, 320 + awards.length * 108 + sortedRows.length * 52);
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Background
  const bg = ctx.createLinearGradient(0, 0, 0, height);
  bg.addColorStop(0, '#092319');
  bg.addColorStop(1, '#120a07');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Outer gold border
  ctx.strokeStyle = '#c69032';
  ctx.lineWidth = 4;
  roundRectPath(ctx, 20, 20, width - 40, height - 40, 28);
  ctx.stroke();

  // Title header
  ctx.fillStyle = '#e0a42b';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText(`NGEBOK POS RONDA · ROOM ${recap.roomCode}`, 52, 72);

  ctx.fillStyle = '#fbf8f1';
  ctx.font = 'bold 38px sans-serif';
  ctx.fillText('AIB TONGKRONGAN MALAM INI', 52, 118);

  ctx.fillStyle = '#b7d9c5';
  ctx.font = '600 18px sans-serif';
  ctx.fillText(
    `${recap.roundsCompleted} Ronde Selesai${recap.rotationCount > 0 ? ` · ${recap.rotationCount}x Kalah Gantian` : ''}`,
    52,
    150
  );

  // Awards
  let y = 182;
  for (const aw of awards) {
    ctx.fillStyle = '#1b110c';
    roundRectPath(ctx, 50, y, width - 100, 90, 18);
    ctx.fill();
    ctx.strokeStyle = aw.accentHex;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.font = '40px sans-serif';
    ctx.fillText(aw.emoji, 74, y + 58);

    ctx.fillStyle = aw.accentHex;
    ctx.font = 'bold 17px sans-serif';
    ctx.fillText(aw.title.toUpperCase(), 138, y + 34);

    ctx.fillStyle = '#fbf8f1';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText(aw.winnerName, 138, y + 66);

    ctx.fillStyle = '#d8d0c1';
    ctx.font = '600 18px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(aw.statText, width - 78, y + 54);
    ctx.textAlign = 'left';

    y += 106;
  }

  // Table summary
  y += 16;
  ctx.fillStyle = '#e7cf9e';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('RINGKASAN KLASEMEN', 52, y);
  y += 18;

  for (const row of sortedRows) {
    ctx.fillStyle = '#152d22';
    roundRectPath(ctx, 50, y, width - 100, 42, 10);
    ctx.fill();

    ctx.fillStyle = '#f2ece0';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText(row.name, 70, y + 27);

    ctx.fillStyle = '#c7bfb0';
    ctx.font = '500 16px sans-serif';
    ctx.textAlign = 'right';
    const netStr = row.totalNetDelta > 0 ? `+${row.totalNetDelta}p` : `${row.totalNetDelta}p`;
    ctx.fillText(
      `Menang ${row.wins} · Bute ${row.buteCount} · Nyolok ${row.layoffsCount} · 🍅 ${row.tomatoesReceived} · Net ${netStr}`,
      width - 70,
      y + 27
    );
    ctx.textAlign = 'left';
    y += 50;
  }

  const dataUrl = canvas.toDataURL('image/png');
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = `ngebok-aib-${recap.roomCode.toLowerCase()}.png`;
  a.click();
}

export function NightRecapModal({
  isOpen,
  recap,
  onClose,
}: {
  isOpen: boolean;
  recap: NightRecapSummary | null;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);

  const awards = useMemo(() => (recap ? buildNightAwards(recap) : []), [recap]);
  const sortedParticipants = useMemo<NightParticipantStats[]>(
    () =>
      recap
        ? [...recap.participants].sort((a, b) => a.totalNetDelta - b.totalNetDelta || b.wins - a.wins)
        : [],
    [recap]
  );

  if (!isOpen || !recap) return null;

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(buildWhatsappText(recap, awards));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="night-recap-title"
      data-testid="night-recap-modal"
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/80 p-0 sm:p-4 overscroll-contain"
    >
      <div className="w-full max-w-lg max-h-[90dvh] rounded-t-2xl sm:rounded-2xl border-2 border-[#c69032] bg-[#160e09] text-[#f7f2e7] shadow-2xl flex flex-col overflow-hidden anim-sheet-up safe-pb">
        <div className="px-4 py-3.5 bg-[#0e3224] border-b border-[#2c5d48] flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#e7cf9e]">
              Room {recap.roomCode} · {recap.roundsCompleted} Ronde
            </p>
            <h2
              id="night-recap-title"
              className="font-display text-lg sm:text-xl font-extrabold text-[#fbf8f1] flex items-center gap-2"
            >
              <Award className="w-5 h-5 text-[#e0a42b]" aria-hidden="true" />
              Aib Tongkrongan Malam Ini
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup rekap malam ini"
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border border-[#2c5d48] bg-[#0a2319] text-[#dce5df] hover:bg-[#143d2d] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {recap.lastRotationNote ? (
            <div className="rounded-xl border border-[#c69032]/70 bg-[#2a1d11] px-3 py-2 text-xs font-semibold text-[#f3dfb6]">
              🔄 {recap.lastRotationNote}
            </div>
          ) : null}

          {awards.length === 0 ? (
            <p className="text-xs text-[#c7bfb0] text-center py-6">
              Mainkan minimal 1 ronde atau lempar tomat dulu biar gelar aib malam ini terkumpul!
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-2">
              {awards.map((aw) => (
                <div
                  key={aw.id}
                  data-testid={`night-award-${aw.id}`}
                  className="rounded-xl border border-[#3a261a] bg-[#1e130d] px-3.5 py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="text-2xl shrink-0" aria-hidden="true">
                      {aw.emoji}
                    </span>
                    <div className="min-w-0">
                      <span
                        className="block text-[10px] font-extrabold uppercase tracking-wider"
                        style={{ color: aw.accentHex }}
                      >
                        {aw.title}
                      </span>
                      <strong className="block font-display text-sm font-extrabold text-[#fbf8f1] truncate">
                        {aw.winnerName}
                      </strong>
                    </div>
                  </div>
                  <span className="text-[11px] font-semibold text-[#dfd1b5] text-right shrink-0">
                    {aw.statText}
                  </span>
                </div>
              ))}
            </div>
          )}

          {sortedParticipants.length > 0 ? (
            <div className="rounded-xl border border-[#3a261a] bg-[#120b07] overflow-hidden">
              <div className="px-3 py-2 border-b border-[#2b1b12] text-[11px] font-bold text-[#e7cf9e]">
                Klasemen &amp; Catatan Meja
              </div>
              <div className="divide-y divide-[#251710]">
                {sortedParticipants.map((p) => (
                  <div
                    key={p.key}
                    className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="font-bold text-[#f2ece0] truncate">{p.name}</span>
                    <span className="font-mono-num text-[11px] text-[#c7bfb0] shrink-0">
                      {p.wins}W · {p.buteCount}B · {p.layoffsCount}🔌 · {p.tomatoesReceived}🍅 ·{' '}
                      <strong className="text-[#e7cf9e]">
                        {p.totalNetDelta > 0 ? `+${p.totalNetDelta}` : p.totalNetDelta}p
                      </strong>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>

        <div className="p-3.5 border-t border-[#3a261a] bg-[#120b07] flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopyText()}
            data-testid="night-recap-copy-btn"
            className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#529274] bg-[#112c21] px-3 text-xs font-bold text-[#c6dfd0] hover:bg-[#173b2d] cursor-pointer"
          >
            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            {copied ? 'Disalin!' : 'Salin Teks WA'}
          </button>
          <button
            type="button"
            onClick={() => downloadNightRecapPng(recap, awards)}
            data-testid="night-recap-download-btn"
            className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#e0a42b] px-3 text-xs font-extrabold text-[#1d120c] hover:bg-[#ebb340] cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Download Kartu PNG
          </button>
        </div>
      </div>
    </div>
  );
}
