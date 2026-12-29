"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import CedulaInteractiva, { type PartidoCedula } from "./CedulaInteractiva";

type Player = { id: string; name: string; number: number | null };
type Team = { id: string; name: string; players?: Player[] };
type MatchEvent = { 
  id: string; 
  type: string; 
  minute: number; 
  suspensionGames?: number | null;
  clipUrl?: string | null;
  player: { player: { id: string; name: string } } 
};
type Match = {
  id: string;
  date: Date;
  homeTeam: Team;
  awayTeam: Team;
  homeScore: number | null;
  awayScore: number | null;
  status: string;
  videoUrl?: string | null;
  cancha?: number | null;
};
type Round = { id: string; number: number; name: string | null; matches: Match[] };
type Torneo = { id: string; name: string; rounds: Round[] };

export default function ResultadosClient({ torneo }: { torneo: Torneo }) {
  const router = useRouter();
  const [editando, setEditando] = useState<string | null>(null);
  const [scores, setScores] = useState<Record<string, { home: string; away: string }>>({});
  const [loading, setLoading] = useState(false);

  // Modal de eventos
  const [modalPartido, setModalPartido] = useState<Match | null>(null);
  const [jugadores, setJugadores] = useState<{ homeTeam: Team; awayTeam: Team } | null>(null);
  const [eventos, setEventos] = useState<MatchEvent[]>([]);
  const [nuevoEvento, setNuevoEvento] = useState({ 
  type: "GOAL", 
  minute: "", 
  playerId: "", 
  assistPlayerId: "",
  suspensionGames: "1"
});
  const [loadingModal, setLoadingModal] = useState(false);

  // Cédula interactiva
  const [cedula, setCedula] = useState<{ partido: PartidoCedula; jornada: number } | null>(null);
  // Primera jornada con partidos pendientes (para marcar suspendidos, igual que en la cédula impresa)
  const jornadaEnJuego = torneo.rounds
    .filter((r) => r.matches.some((m) => m.status === "SCHEDULED" || m.status === "LIVE"))
    .reduce<number | null>((min, r) => (min === null || r.number < min ? r.number : min), null);

  // Tlachtli TV: link de video del partido y clips por evento
  const [videoEdit, setVideoEdit] = useState<{ matchId: string; url: string } | null>(null);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [clipEdit, setClipEdit] = useState<{ eventId: string; url: string } | null>(null);
  const [clipError, setClipError] = useState<string | null>(null);

  async function guardarVideo() {
    if (!videoEdit) return;
    setLoading(true);
    setVideoError(null);
    const res = await fetch(`/api/admin/partidos/${videoEdit.matchId}/video`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ videoUrl: videoEdit.url }),
    });
    setLoading(false);
    if (!res.ok) {
      const j = await res.json().catch(() => null);
      setVideoError(j?.error ?? "No se pudo guardar el video");
      return;
    }
    setVideoEdit(null);
    router.refresh();
  }

  async function guardarClip() {
    if (!modalPartido || !clipEdit) return;
    setLoadingModal(true);
    setClipError(null);
    const res = await fetch(`/api/admin/partidos/${modalPartido.id}/eventos`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ eventId: clipEdit.eventId, clipUrl: clipEdit.url }),
    });
    if (res.ok) {
      const { clipUrl } = await res.json();
      setEventos((prev) => prev.map((e) => (e.id === clipEdit.eventId ? { ...e, clipUrl } : e)));
      setClipEdit(null);
    } else {
      const j = await res.json().catch(() => null);
      setClipError(j?.error ?? "No se pudo guardar el clip");
    }
    setLoadingModal(false);
  }

  function iniciarEdicion(match: Match) {
    setEditando(match.id);
    setScores((prev) => ({
      ...prev,
      [match.id]: {
        home: match.homeScore?.toString() ?? "",
        away: match.awayScore?.toString() ?? "",
      },
    }));
  }

  async function guardarResultado(matchId: string) {
    const score = scores[matchId];
    if (score.home === "" || score.away === "") return;
    setLoading(true);
    await fetch(`/api/admin/partidos/${matchId}/resultado`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        homeScore: Number(score.home),
        awayScore: Number(score.away),
        status: "FINISHED",
      }),
    });
    setEditando(null);
    setLoading(false);
    router.refresh();
  }

  async function marcarEnVivo(matchId: string) {
    setLoading(true);
    await fetch(`/api/admin/partidos/${matchId}/resultado`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "LIVE" }),
    });
    setLoading(false);
    router.refresh();
  }

  async function cancelarPartido(matchId: string) {
    if (!confirm("¿Cancelar este partido?")) return;
    setLoading(true);
    await fetch(`/api/admin/partidos/${matchId}/resultado`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "CANCELLED" }),
    });
    setLoading(false);
    router.refresh();
  }

  async function abrirEventos(match: Match) {
    setModalPartido(match);
    setLoadingModal(true);
    const [jugRes, evRes] = await Promise.all([
      fetch(`/api/admin/partidos/${match.id}/jugadores`).then(r => r.json()),
      fetch(`/api/admin/partidos/${match.id}/eventos`).then(r => r.json()),
    ]);
    setJugadores(jugRes);
    setEventos(evRes);
    setLoadingModal(false);
  }

  async function agregarEvento() {
    if (!modalPartido || !nuevoEvento.playerId) return;
    setLoadingModal(true);
    await fetch(`/api/admin/partidos/${modalPartido.id}/eventos`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
  ...nuevoEvento,
      suspensionGames: nuevoEvento.type === "RED_CARD" ? Number(nuevoEvento.suspensionGames) : null,
    }),
    });
    // Recargar eventos
    const evRes = await fetch(`/api/admin/partidos/${modalPartido.id}/eventos`).then(r => r.json());
    setEventos(evRes);
    setNuevoEvento({ type: "GOAL", minute: "", playerId: "", assistPlayerId: "", suspensionGames: "1" });
    setLoadingModal(false);
    router.refresh();
  }

  async function eliminarEvento(eventId: string) {
    if (!modalPartido) return;
    setLoadingModal(true);
    await fetch(`/api/admin/partidos/${modalPartido.id}/eventos`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ eventId }),
    });
    const evRes = await fetch(`/api/admin/partidos/${modalPartido.id}/eventos`).then(r => r.json());
    setEventos(evRes);
    setLoadingModal(false);
    router.refresh();
  }

  const allPlayers = jugadores
    ? [...(jugadores.homeTeam.players ?? []).map(p => ({ ...p, team: jugadores.homeTeam.name })),
       ...(jugadores.awayTeam.players ?? []).map(p => ({ ...p, team: jugadores.awayTeam.name }))]
    : [];

  if (torneo.rounds.length === 0) {
    return (
      <div className="text-center py-20 border border-dashed border-gray-800 rounded-2xl">
        <p className="text-4xl mb-4">📅</p>
        <p className="text-gray-400 font-medium">No hay calendario generado</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-black text-white">Resultados</h2>
        <p className="text-gray-500 text-sm mt-1">Carga los marcadores y eventos de cada partido</p>
      </div>

      {torneo.rounds.map((round) => (
        <div key={round.id} className="bg-gray-900 border border-gray-800 rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-gray-800 flex items-center justify-between">
            <h3 className="text-white font-bold">{round.name ?? `Jornada ${round.number}`}</h3>
            <span className="text-xs text-gray-500">
              {round.matches.filter(m => m.status === "FINISHED").length}/{round.matches.length} jugados
            </span>
          </div>

          <div className="divide-y divide-gray-800">
            {round.matches.map((m) => {
              const isEditing = editando === m.id;
              const score = scores[m.id];

              return (
                <div key={m.id} className="px-6 py-4">
                  <div className="flex items-center gap-4">
                    <span className="text-xs text-gray-600 w-16 flex-shrink-0">
                      {new Date(m.date).toLocaleDateString("es-MX", { day: "numeric", month: "short" })}
                    </span>

                    <div className="flex items-center gap-3 flex-1">
                      <span className={`text-sm font-semibold text-right flex-1 ${m.status === "FINISHED" && (m.homeScore ?? 0) > (m.awayScore ?? 0) ? "text-white" : "text-gray-400"}`}>
                        {m.homeTeam.name}
                      </span>

                      {isEditing ? (
                        <div className="flex items-center gap-2">
                          <input type="number" min={0} max={99}
                            value={score?.home ?? ""}
                            onChange={(e) => setScores(prev => ({ ...prev, [m.id]: { ...prev[m.id], home: e.target.value } }))}
                            className="w-14 bg-gray-800 border border-gray-600 rounded-lg px-2 py-1.5 text-white text-center font-bold focus:outline-none focus:border-green-500"
                          />
                          <span className="text-gray-500 font-bold">-</span>
                          <input type="number" min={0} max={99}
                            value={score?.away ?? ""}
                            onChange={(e) => setScores(prev => ({ ...prev, [m.id]: { ...prev[m.id], away: e.target.value } }))}
                            className="w-14 bg-gray-800 border border-gray-600 rounded-lg px-2 py-1.5 text-white text-center font-bold focus:outline-none focus:border-green-500"
                          />
                        </div>
                      ) : (
                        <div className="text-center min-w-[80px]">
                          {m.status === "FINISHED" ? (
                            <span className="bg-gray-800 text-white font-black px-3 py-1 rounded-lg text-sm">
                              {m.homeScore} - {m.awayScore}
                            </span>
                          ) : m.status === "LIVE" ? (
                            <span className="bg-green-900/50 text-green-400 font-black px-3 py-1 rounded-lg text-sm animate-pulse">EN VIVO</span>
                          ) : m.status === "CANCELLED" ? (
                            <span className="text-red-400 text-xs font-bold">CANCELADO</span>
                          ) : (
                            <span className="text-gray-600 text-xs font-bold bg-gray-800 px-3 py-1 rounded-lg">VS</span>
                          )}
                        </div>
                      )}

                      <span className={`text-sm font-semibold flex-1 ${m.status === "FINISHED" && (m.awayScore ?? 0) > (m.homeScore ?? 0) ? "text-white" : "text-gray-400"}`}>
                        {m.awayTeam.name}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 flex-shrink-0">
                      {isEditing ? (
                        <>
                          <button onClick={() => guardarResultado(m.id)} disabled={loading}
                            className="text-xs bg-green-600 hover:bg-green-500 text-white font-bold px-3 py-1.5 rounded-lg transition">
                            Guardar
                          </button>
                          <button onClick={() => setEditando(null)}
                            className="text-xs bg-gray-700 hover:bg-gray-600 text-gray-400 font-bold px-3 py-1.5 rounded-lg transition">
                            Cancelar
                          </button>
                        </>
                      ) : (
                        <>
                          {m.status !== "CANCELLED" && (
                            <button
                              onClick={() => {
                                setVideoError(null);
                                setVideoEdit(videoEdit?.matchId === m.id ? null : { matchId: m.id, url: m.videoUrl ?? "" });
                              }}
                              title={m.videoUrl ? "Este partido tiene video" : "Agregar video del partido"}
                              className={`text-xs font-bold px-3 py-1.5 rounded-lg transition ${
                                m.videoUrl
                                  ? "bg-purple-600 hover:bg-purple-500 text-white"
                                  : "bg-purple-900/30 hover:bg-purple-900/50 text-purple-300"
                              }`}>
                              {m.videoUrl ? "▶ Video" : "+ Video"}
                            </button>
                          )}
                          {m.status !== "CANCELLED" && (
                            <button onClick={() => setCedula({ partido: m, jornada: round.number })}
                              className="text-xs bg-green-600 hover:bg-green-500 text-white font-bold px-3 py-1.5 rounded-lg transition">
                              Cédula
                            </button>
                          )}
                          {m.status === "FINISHED" && (
                            <button onClick={() => abrirEventos(m)}
                              className="text-xs bg-yellow-900/40 hover:bg-yellow-900/60 text-yellow-400 font-bold px-3 py-1.5 rounded-lg transition">
                              Eventos
                            </button>
                          )}
                          {m.status !== "CANCELLED" && (
                            <button onClick={() => iniciarEdicion(m)}
                              className="text-xs bg-blue-900/40 hover:bg-blue-900/60 text-blue-400 font-bold px-3 py-1.5 rounded-lg transition">
                              {m.status === "FINISHED" ? "Editar" : "Cargar resultado"}
                            </button>
                          )}
                          {m.status === "SCHEDULED" && (
                            <button onClick={() => marcarEnVivo(m.id)}
                              className="text-xs bg-green-900/40 hover:bg-green-900/60 text-green-400 font-bold px-3 py-1.5 rounded-lg transition">
                              En vivo
                            </button>
                          )}
                          {m.status !== "FINISHED" && m.status !== "CANCELLED" && (
                            <button onClick={() => cancelarPartido(m.id)}
                              className="text-xs bg-red-900/20 hover:bg-red-900/40 text-red-400 font-bold px-3 py-1.5 rounded-lg transition">
                              Cancelar
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  {videoEdit?.matchId === m.id && (
                    <div className="mt-3 rounded-xl border border-purple-900/50 bg-purple-950/20 p-3">
                      <label htmlFor={`video-${m.id}`} className="text-xs font-bold text-purple-300 block mb-1.5">
                        Video del partido (YouTube en vivo o grabado)
                      </label>
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <input
                          id={`video-${m.id}`}
                          type="url"
                          autoFocus
                          placeholder="https://youtube.com/live/..."
                          value={videoEdit.url}
                          onChange={(e) => setVideoEdit({ matchId: m.id, url: e.target.value })}
                          onKeyDown={(e) => e.key === "Enter" && guardarVideo()}
                          className="flex-1 bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-purple-500"
                        />
                        <div className="flex gap-2">
                          <button onClick={guardarVideo} disabled={loading}
                            className="text-xs bg-purple-600 hover:bg-purple-500 text-white font-bold px-4 py-2 rounded-lg transition">
                            Guardar
                          </button>
                          {m.videoUrl && (
                            <button onClick={() => setVideoEdit({ matchId: m.id, url: "" })}
                              className="text-xs bg-gray-700 hover:bg-gray-600 text-gray-300 font-bold px-3 py-2 rounded-lg transition">
                              Vaciar
                            </button>
                          )}
                        </div>
                      </div>
                      {videoError && <p className="text-xs text-red-400 mt-1.5">{videoError}</p>}
                      <p className="text-xs text-gray-500 mt-1.5">Se verá en la app y en la página de la liga. Para quitarlo, vacía el campo y guarda.</p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ))}

      {cedula && (
        <CedulaInteractiva
          partido={cedula.partido}
          jornada={cedula.jornada}
          jornadaEnJuego={jornadaEnJuego}
          torneoNombre={torneo.name}
          onCerrar={(huboCambios) => {
            setCedula(null);
            if (huboCambios) router.refresh();
          }}
        />
      )}

      {/* Modal de eventos */}
      {modalPartido && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 px-4">
          <div className="bg-gray-900 border border-gray-700 rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">

            {/* Header */}
            <div className="px-6 py-5 border-b border-gray-800 flex items-center justify-between">
              <div>
                <h3 className="text-white font-black">Eventos del Partido</h3>
                <p className="text-gray-500 text-sm mt-0.5">
                  {modalPartido.homeTeam.name} {modalPartido.homeScore} - {modalPartido.awayScore} {modalPartido.awayTeam.name}
                </p>
              </div>
              <button onClick={() => setModalPartido(null)}
                className="text-gray-500 hover:text-white text-xl font-bold transition">✕</button>
            </div>

            <div className="px-6 py-5 space-y-6">

              {/* Agregar evento */}
              <div>
                <h4 className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-3">Agregar Evento</h4>
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs text-gray-500 block mb-1">Tipo</label>
                      <select
                        value={nuevoEvento.type}
                        onChange={(e) => setNuevoEvento({ ...nuevoEvento, type: e.target.value })}
                        className="w-full bg-gray-800 border border-gray-700 rounded-xl px-3 py-2.5 text-white text-sm focus:outline-none focus:border-green-500">
                        <option value="GOAL">⚽ Gol</option>
                        <option value="SUBSTITUTION">🅰️ Asistencia</option>
                        <option value="YELLOW_CARD">🟨 Tarjeta Amarilla</option>
                        <option value="RED_CARD">🟥 Tarjeta Roja</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-xs text-gray-500 block mb-1">Minuto (opcional)</label>
                      <input
                        type="number" min={1} max={120}
                        placeholder="45"
                        value={nuevoEvento.minute}
                        onChange={(e) => setNuevoEvento({ ...nuevoEvento, minute: e.target.value })}
                        className="w-full bg-gray-800 border border-gray-700 rounded-xl px-3 py-2.5 text-white text-sm focus:outline-none focus:border-green-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-xs text-gray-500 block mb-1">
                      {nuevoEvento.type === "GOAL" ? "Goleador" : "Jugador"}
                    </label>
                    <select
                      value={nuevoEvento.playerId}
                      onChange={(e) => setNuevoEvento({ ...nuevoEvento, playerId: e.target.value })}
                      className="w-full bg-gray-800 border border-gray-700 rounded-xl px-3 py-2.5 text-white text-sm focus:outline-none focus:border-green-500">
                      <option value="">Seleccionar jugador</option>
                      {jugadores && (
                        <>
                          <optgroup label={jugadores.homeTeam.name}>
                            {(jugadores.homeTeam.players ?? []).map(p => (
                              <option key={p.id} value={p.id}>{p.number ? `#${p.number} ` : ""}{p.name}</option>
                            ))}
                          </optgroup>
                          <optgroup label={jugadores.awayTeam.name}>
                            {(jugadores.awayTeam.players ?? []).map(p => (
                              <option key={p.id} value={p.id}>{p.number ? `#${p.number} ` : ""}{p.name}</option>
                            ))}
                          </optgroup>
                        </>
                      )}
                    </select>
                  </div>

                  {nuevoEvento.type === "GOAL" && (
                    <div>
                      <label className="text-xs text-gray-500 block mb-1">Asistencia (opcional)</label>
                      <select
                        value={nuevoEvento.assistPlayerId}
                        onChange={(e) => setNuevoEvento({ ...nuevoEvento, assistPlayerId: e.target.value })}
                        className="w-full bg-gray-800 border border-gray-700 rounded-xl px-3 py-2.5 text-white text-sm focus:outline-none focus:border-green-500">
                        <option value="">Sin asistencia</option>
                        {allPlayers.filter(p => p.id !== nuevoEvento.playerId).map(p => (
                          <option key={p.id} value={p.id}>{p.number ? `#${p.number} ` : ""}{p.name} ({p.team})</option>
                        ))}
                      </select>
                    </div>
                  )}
                    {nuevoEvento.type === "RED_CARD" && (
                    <div>
                      <label className="text-xs text-gray-500 block mb-1">Juegos de suspensión</label>
                      <div className="flex gap-2">
                        {[1, 2, 3, 4, 5].map(n => (
                          <button
                            key={n}
                            onClick={() => setNuevoEvento({ ...nuevoEvento, suspensionGames: String(n) })}
                            className={`flex-1 py-2 rounded-xl font-bold text-sm transition border ${
                              nuevoEvento.suspensionGames === String(n)
                                ? "bg-red-600 border-red-600 text-white"
                                : "bg-gray-800 border-gray-700 text-gray-400 hover:border-gray-500"
                            }`}
                          >
                            {n}
                          </button>
                        ))}
                      </div>
                      <p className="text-xs text-gray-600 mt-1">El jugador no podrá jugar los próximos {nuevoEvento.suspensionGames} partido(s)</p>
                    </div>
                  )}
                  <button onClick={agregarEvento} disabled={loadingModal || !nuevoEvento.playerId}
                    className="w-full bg-green-600 hover:bg-green-500 disabled:bg-gray-700 disabled:text-gray-500 text-white font-bold py-3 rounded-xl transition text-sm">
                    Agregar evento
                  </button>
                </div>
              </div>

              {/* Lista de eventos */}
              <div>
                <h4 className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-3">
                  Eventos registrados ({eventos.length})
                </h4>
                {eventos.length === 0 ? (
                  <p className="text-gray-600 text-sm text-center py-4">Sin eventos registrados</p>
                ) : (
                  <div className="space-y-2">
                  {eventos.map((ev) => (
                    <div key={ev.id} className={`flex items-center justify-between rounded-xl px-4 py-3 ${
                      ev.type === "RED_CARD" ? "bg-red-950/40 border border-red-900/50" :
                      ev.type === "YELLOW_CARD" ? "bg-yellow-950/40 border border-yellow-900/50" :
                      "bg-gray-800"
                    }`}>
                      <div className="flex items-center gap-3">
                        <span className="text-lg">
                          {ev.type === "GOAL" ? "⚽" : ev.type === "SUBSTITUTION" ? "🅰️" : ev.type === "YELLOW_CARD" ? "🟨" : "🟥"}
                        </span>
                        <div>
                          <p className="text-white text-sm font-medium">{ev.player.player.name}</p>
                          <p className="text-gray-500 text-xs">
                            {ev.type === "GOAL" ? "Gol" : ev.type === "SUBSTITUTION" ? "Asistencia" : ev.type === "YELLOW_CARD" ? "Tarjeta Amarilla" : "Tarjeta Roja"}{ev.minute ? ` · min ${ev.minute}` : ""}
                          </p>
                          {ev.type === "RED_CARD" && ev.suspensionGames && (
                            <p className="text-red-400 text-xs font-bold mt-0.5">🚫 Suspendido {ev.suspensionGames} partido(s)</p>
                          )}
                          {clipEdit?.eventId === ev.id ? (
                            <div className="mt-2">
                              <div className="flex gap-2">
                                <input
                                  type="url"
                                  autoFocus
                                  aria-label="Link del clip"
                                  placeholder="https://youtube.com/shorts/..."
                                  value={clipEdit.url}
                                  onChange={(e) => setClipEdit({ eventId: ev.id, url: e.target.value })}
                                  onKeyDown={(e) => e.key === "Enter" && guardarClip()}
                                  className="w-full min-w-0 bg-gray-900 border border-gray-700 rounded-lg px-2 py-1 text-white text-xs focus:outline-none focus:border-purple-500"
                                />
                                <button onClick={guardarClip} disabled={loadingModal}
                                  className="text-xs bg-purple-600 hover:bg-purple-500 text-white font-bold px-2.5 rounded-lg">
                                  Guardar
                                </button>
                              </div>
                              {clipError && <p className="text-xs text-red-400 mt-1">{clipError}</p>}
                            </div>
                          ) : (
                            <button
                              onClick={() => { setClipError(null); setClipEdit({ eventId: ev.id, url: ev.clipUrl ?? "" }); }}
                              className={`mt-1 text-xs font-bold transition ${ev.clipUrl ? "text-purple-300 hover:text-purple-200" : "text-gray-500 hover:text-purple-300"}`}>
                              {ev.clipUrl ? "▶ Tiene clip · cambiar" : "+ Agregar clip"}
                            </button>
                          )}
                        </div>
                      </div>
                        <button onClick={() => eliminarEvento(ev.id)}
                          className="text-xs text-red-400 hover:text-red-300 transition">
                          Eliminar
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

            </div>
          </div>
        </div>
      )}
    </div>
  );
}