"use client";

// Cédula arbitral interactiva: la misma hoja que se imprime desde Calendario,
// pero en pantalla. Cada toque en G / TA / TR guarda el evento al momento; el
// minuto es opcional y se puede poner después en la lista de abajo.
import { useEffect, useMemo, useState } from "react";

type Player = {
  id: string;
  name: string;
  number: number | null;
  position: string | null;
  teamId: string;
  suspendedUntil: number | null;
};
type Team = { id: string; name: string; players: Player[] };
type Evento = {
  id: string;
  type: "GOAL" | "YELLOW_CARD" | "RED_CARD" | "SUBSTITUTION";
  minute: number;
  suspensionGames?: number | null;
  createdAt?: string | null;
  player: { player: { id: string; name: string; teamId: string } };
};
export type PartidoCedula = {
  id: string;
  date: Date;
  cancha?: number | null;
  status: string;
  homeScore: number | null;
  awayScore: number | null;
  homeTeam: { id: string; name: string };
  awayTeam: { id: string; name: string };
};

type Tipo = "GOAL" | "YELLOW_CARD" | "RED_CARD";
const COLUMNAS: { tipo: Tipo; corto: string; largo: string; uno: string; color: string }[] = [
  { tipo: "GOAL", corto: "G", largo: "Goles", uno: "un gol", color: "text-white" },
  { tipo: "YELLOW_CARD", corto: "TA", largo: "Tarjetas amarillas", uno: "una amarilla", color: "text-yellow-400" },
  { tipo: "RED_CARD", corto: "TR", largo: "Tarjetas rojas", uno: "una roja", color: "text-red-400" },
];
const ICONO: Record<string, string> = { GOAL: "⚽", YELLOW_CARD: "🟨", RED_CARD: "🟥", SUBSTITUTION: "🅰️" };
const TEXTO: Record<string, string> = { GOAL: "Gol", YELLOW_CARD: "Amarilla", RED_CARD: "Roja", SUBSTITUTION: "Asistencia" };

function posCorta(p: string | null) {
  if (!p) return "";
  return p === "Portero" ? "POR" : p === "Defensa" ? "DEF" : p === "Mediocampista" ? "MED" : "DEL";
}

export default function CedulaInteractiva({
  partido,
  jornada,
  jornadaEnJuego,
  torneoNombre,
  onCerrar,
}: {
  partido: PartidoCedula;
  jornada: number;
  jornadaEnJuego: number | null;
  torneoNombre: string;
  onCerrar: (huboCambios: boolean) => void;
}) {
  const [equipos, setEquipos] = useState<{ homeTeam: Team; awayTeam: Team } | null>(null);
  const [eventos, setEventos] = useState<Evento[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null); // "playerId:tipo" o id de evento
  const [rojaPendiente, setRojaPendiente] = useState<string | null>(null); // playerId
  const [cambios, setCambios] = useState(false);
  const [marcador, setMarcador] = useState<{ home: string; away: string } | null>(null);
  const [guardandoMarcador, setGuardandoMarcador] = useState(false);
  const [minutos, setMinutos] = useState<Record<string, string>>({});

  async function recargarEventos() {
    const r = await fetch(`/api/admin/partidos/${partido.id}/eventos`);
    if (!r.ok) throw new Error();
    const evs: Evento[] = await r.json();
    setEventos(evs);
    return evs;
  }

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const [jr, evs] = await Promise.all([
          fetch(`/api/admin/partidos/${partido.id}/jugadores`).then((r) => {
            if (!r.ok) throw new Error();
            return r.json();
          }),
          recargarEventos(),
        ]);
        if (!vivo) return;
        setEquipos(jr);
        // Si el partido ya tenía un marcador distinto a los goles capturados
        // (autogoles, resultados viejos), se respeta el guardado.
        const gh = evs.filter((e) => e.type === "GOAL" && e.player.player.teamId === partido.homeTeam.id).length;
        const ga = evs.filter((e) => e.type === "GOAL" && e.player.player.teamId === partido.awayTeam.id).length;
        if (
          partido.status === "FINISHED" &&
          partido.homeScore != null &&
          partido.awayScore != null &&
          (partido.homeScore !== gh || partido.awayScore !== ga)
        ) {
          setMarcador({ home: String(partido.homeScore), away: String(partido.awayScore) });
        }
      } catch {
        if (vivo) setError("No se pudo cargar la cédula. Revisa tu conexión e intenta de nuevo.");
      } finally {
        if (vivo) setCargando(false);
      }
    })();
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partido.id]);

  // Cuántos G / TA / TR lleva cada jugador
  const conteo = useMemo(() => {
    const c: Record<string, Record<string, Evento[]>> = {};
    for (const e of eventos) {
      const pid = e.player.player.id;
      c[pid] ??= {};
      (c[pid][e.type] ??= []).push(e);
    }
    return c;
  }, [eventos]);

  const golesLocal = eventos.filter((e) => e.type === "GOAL" && e.player.player.teamId === partido.homeTeam.id).length;
  const golesVisita = eventos.filter((e) => e.type === "GOAL" && e.player.player.teamId === partido.awayTeam.id).length;
  const marcadorHome = marcador ? marcador.home : String(golesLocal);
  const marcadorAway = marcador ? marcador.away : String(golesVisita);

  async function sumar(jugador: Player, tipo: Tipo, suspensionGames?: number) {
    const clave = `${jugador.id}:${tipo}`;
    if (ocupado) return;
    setOcupado(clave);
    setError(null);
    try {
      const r = await fetch(`/api/admin/partidos/${partido.id}/eventos`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: tipo, playerId: jugador.id, suspensionGames: suspensionGames ?? null }),
      });
      if (!r.ok) {
        const j = await r.json().catch(() => null);
        throw new Error(j?.error ?? "No se pudo guardar");
      }
      await recargarEventos();
      setCambios(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar");
    } finally {
      setOcupado(null);
      setRojaPendiente(null);
    }
  }

  async function restar(jugador: Player, tipo: Tipo) {
    const lista = conteo[jugador.id]?.[tipo] ?? [];
    const ultimo = lista[lista.length - 1];
    if (!ultimo || ocupado) return;
    await borrar(ultimo.id, `${jugador.id}:${tipo}`);
  }

  async function borrar(eventId: string, clave = eventId) {
    if (ocupado) return;
    setOcupado(clave);
    setError(null);
    try {
      const r = await fetch(`/api/admin/partidos/${partido.id}/eventos`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventId }),
      });
      if (!r.ok) throw new Error();
      await recargarEventos();
      setCambios(true);
    } catch {
      setError("No se pudo quitar el evento");
    } finally {
      setOcupado(null);
    }
  }

  async function guardarMinuto(ev: Evento) {
    const valor = minutos[ev.id];
    if (valor === undefined || valor === (ev.minute ? String(ev.minute) : "")) return;
    setOcupado(ev.id);
    setError(null);
    try {
      const r = await fetch(`/api/admin/partidos/${partido.id}/eventos`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventId: ev.id, minute: valor }),
      });
      if (!r.ok) throw new Error();
      const { minute } = await r.json();
      setEventos((prev) => prev.map((e) => (e.id === ev.id ? { ...e, minute } : e)));
      setMinutos((prev) => {
        const n = { ...prev };
        delete n[ev.id];
        return n;
      });
      setCambios(true);
    } catch {
      setError("No se pudo guardar el minuto");
    } finally {
      setOcupado(null);
    }
  }

  async function guardarMarcador() {
    const h = Number(marcadorHome);
    const a = Number(marcadorAway);
    if (!Number.isInteger(h) || !Number.isInteger(a) || h < 0 || a < 0 || h > 99 || a > 99) {
      setError("El marcador debe ser un número entre 0 y 99");
      return;
    }
    setGuardandoMarcador(true);
    setError(null);
    try {
      const r = await fetch(`/api/admin/partidos/${partido.id}/resultado`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ homeScore: h, awayScore: a, status: "FINISHED" }),
      });
      if (!r.ok) throw new Error();
      onCerrar(true);
    } catch {
      setError("No se pudo guardar el marcador");
      setGuardandoMarcador(false);
    }
  }

  const fecha = new Date(partido.date);

  function tablaEquipo(equipo: Team, lado: "Local" | "Visitante") {
    const jugadores = [...(equipo.players ?? [])].sort(
      (a, b) => (a.number ?? 99) - (b.number ?? 99) || a.name.localeCompare(b.name)
    );
    return (
      <section className="min-w-0 overflow-x-auto rounded-xl border border-gray-800">
        <h3 className="bg-green-700 px-3 py-2 text-center text-sm font-black uppercase tracking-wide text-white">
          {equipo.name}
          <span className="ml-2 text-xs font-bold text-green-200">{lado}</span>
        </h3>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-800 text-[11px] font-bold uppercase text-gray-500">
              <th scope="col" className="w-7 px-1.5 py-2 text-left sm:w-8 sm:px-2">#</th>
              <th scope="col" className="px-1 py-2 text-left">Nombre</th>
              {COLUMNAS.map((c) => (
                <th key={c.tipo} scope="col" className={`w-[4.25rem] px-0.5 py-2 text-center sm:w-[5.5rem] sm:px-1 ${c.color}`}>
                  <abbr title={c.largo} className="no-underline">{c.corto}</abbr>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {jugadores.length === 0 && (
              <tr>
                <td colSpan={5} className="px-3 py-6 text-center text-gray-500">Este equipo no tiene jugadores registrados</td>
              </tr>
            )}
            {jugadores.map((j, i) => {
              // La roja de este mismo partido no lo marca suspendido aquí
              const suspendido =
                !(conteo[j.id]?.RED_CARD?.length) &&
                j.suspendedUntil != null &&
                jornada <= j.suspendedUntil &&
                (jornadaEnJuego === null || jornada >= jornadaEnJuego);
              return (
                <tr key={j.id} className={`${i % 2 === 0 ? "bg-gray-900" : "bg-gray-950/40"} align-middle`}>
                  <td className="px-1.5 py-1.5 font-score sm:px-2 text-gray-400 tabular-nums">{j.number ?? "–"}</td>
                  <td className="min-w-0 px-1 py-1.5">
                    <span className={`block truncate ${suspendido ? "text-red-400 line-through" : "text-white"}`}>{j.name}</span>
                    <span className="text-[10px] font-bold text-gray-500">
                      {suspendido ? <span className="text-red-400">SUSPENDIDO</span> : posCorta(j.position)}
                    </span>
                    {rojaPendiente === j.id && (
                      <div className="mt-1.5 rounded-lg border border-red-900/60 bg-red-950/40 p-2">
                        <p className="mb-1 text-[11px] font-bold text-red-300">Juegos de suspensión</p>
                        <div className="flex gap-1">
                          {[1, 2, 3, 4, 5].map((n) => (
                            <button
                              key={n}
                              type="button"
                              onClick={() => sumar(j, "RED_CARD", n)}
                              disabled={!!ocupado}
                              className="h-8 w-8 rounded-md bg-red-700 text-sm font-black text-white hover:bg-red-600 disabled:opacity-50"
                            >
                              {n}
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={() => setRojaPendiente(null)}
                            className="ml-1 rounded-md px-2 text-xs font-bold text-gray-400 hover:text-white"
                          >
                            Cancelar
                          </button>
                        </div>
                      </div>
                    )}
                  </td>
                  {COLUMNAS.map((c) => {
                    const n = conteo[j.id]?.[c.tipo]?.length ?? 0;
                    const clave = `${j.id}:${c.tipo}`;
                    const enCurso = ocupado === clave;
                    return (
                      <td key={c.tipo} className="px-0.5 py-1.5 sm:px-1">
                        <div className="flex items-center justify-center gap-0.5">
                          <button
                            type="button"
                            aria-label={`Quitar ${c.uno} a ${j.name}`}
                            onClick={() => restar(j, c.tipo)}
                            disabled={n === 0 || !!ocupado}
                            className="h-9 w-5 rounded-md text-base font-bold text-gray-400 sm:h-8 sm:w-7 hover:bg-gray-800 hover:text-white disabled:opacity-25"
                          >
                            −
                          </button>
                          <span
                            aria-live="polite"
                            className={`w-4 text-center font-score sm:w-5 text-base font-black tabular-nums ${n ? c.color : "text-gray-700"} ${enCurso ? "animate-pulse" : ""}`}
                          >
                            {n}
                          </span>
                          <button
                            type="button"
                            aria-label={`Agregar ${c.uno} a ${j.name}`}
                            onClick={() => (c.tipo === "RED_CARD" ? setRojaPendiente(j.id) : sumar(j, c.tipo))}
                            disabled={!!ocupado}
                            className="h-9 w-7 rounded-md bg-gray-800 text-base font-bold text-white hover:bg-green-700 disabled:opacity-40"
                          >
                            +
                          </button>
                        </div>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    );
  }

  // Lista de eventos en el orden en que se capturaron
  const lista = [...eventos].sort(
    (a, b) => new Date(a.createdAt ?? 0).getTime() - new Date(b.createdAt ?? 0).getTime()
  );
  const nombreEquipo = (teamId: string) =>
    teamId === partido.homeTeam.id ? partido.homeTeam.name : partido.awayTeam.name;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/80 px-2 py-4 sm:px-4 sm:py-8"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cedula-titulo"
    >
      <div className="w-full max-w-5xl rounded-2xl border border-gray-700 bg-gray-950">
        {/* Encabezado como el de la cédula impresa */}
        <header className="relative rounded-t-2xl bg-green-700 px-4 py-4 text-center text-white">
          <h2 id="cedula-titulo" className="t-titulo text-2xl sm:text-3xl">Cédula arbitral</h2>
          <p className="text-sm font-bold uppercase">{torneoNombre}</p>
          <p className="text-xs text-green-100">
            Jornada {jornada} ·{" "}
            {fecha.toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Mexico_City" })}
            {" · "}
            {fecha.toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit", timeZone: "America/Mexico_City" })}
            {partido.cancha ? ` · Cancha ${partido.cancha}` : ""}
          </p>
          <button
            type="button"
            onClick={() => onCerrar(cambios)}
            aria-label="Cerrar cédula"
            className="absolute right-3 top-3 rounded-lg px-2 py-1 text-xl font-bold text-green-100 hover:bg-black/20 hover:text-white"
          >
            ✕
          </button>
        </header>

        {/* Marcador */}
        <div className="flex flex-wrap items-center justify-center gap-3 border-b border-gray-800 px-4 py-4">
          <span className="min-w-0 flex-1 truncate text-right text-sm font-bold text-white sm:text-base">{partido.homeTeam.name}</span>
          <div className="flex items-center gap-2">
            <input
              aria-label={`Goles de ${partido.homeTeam.name}`}
              inputMode="numeric"
              value={marcadorHome}
              onChange={(e) => setMarcador({ home: e.target.value.replace(/\D/g, ""), away: marcadorAway })}
              className="h-14 w-16 rounded-xl border border-gray-700 bg-gray-900 text-center font-score text-3xl font-black text-white focus:border-green-500 focus:outline-none"
            />
            <span className="text-2xl font-black text-gray-600">–</span>
            <input
              aria-label={`Goles de ${partido.awayTeam.name}`}
              inputMode="numeric"
              value={marcadorAway}
              onChange={(e) => setMarcador({ home: marcadorHome, away: e.target.value.replace(/\D/g, "") })}
              className="h-14 w-16 rounded-xl border border-gray-700 bg-gray-900 text-center font-score text-3xl font-black text-white focus:border-green-500 focus:outline-none"
            />
          </div>
          <span className="min-w-0 flex-1 truncate text-sm font-bold text-white sm:text-base">{partido.awayTeam.name}</span>
          <p className="w-full text-center text-xs text-gray-500">
            {marcador && (Number(marcador.home) !== golesLocal || Number(marcador.away) !== golesVisita) ? (
              <>
                Los goles capturados suman {golesLocal}–{golesVisita}.{" "}
                <button type="button" onClick={() => setMarcador(null)} className="font-bold text-green-400 hover:underline">
                  Usar {golesLocal}–{golesVisita}
                </button>
              </>
            ) : (
              "El marcador se llena solo con los goles. Cámbialo a mano si hubo autogoles."
            )}
          </p>
        </div>

        {error && (
          <p role="alert" className="mx-4 mt-4 rounded-lg border border-red-900 bg-red-950/50 px-3 py-2 text-sm text-red-300">
            {error}
          </p>
        )}

        {cargando ? (
          <p className="px-4 py-16 text-center text-gray-500">Cargando cédula…</p>
        ) : equipos ? (
          <div className="grid gap-4 p-3 sm:p-4 lg:grid-cols-2">
            {tablaEquipo(equipos.homeTeam, "Local")}
            {tablaEquipo(equipos.awayTeam, "Visitante")}
          </div>
        ) : null}

        {/* Minutos opcionales */}
        {lista.length > 0 && (
          <section className="mx-3 mb-4 rounded-xl border border-gray-800 sm:mx-4">
            <h3 className="border-b border-gray-800 px-4 py-3 text-sm font-bold text-white">
              Eventos capturados ({lista.length})
              <span className="ml-2 text-xs font-normal text-gray-500">El minuto es opcional</span>
            </h3>
            <ul className="divide-y divide-gray-800">
              {lista.map((ev) => (
                <li key={ev.id} className="flex items-center gap-3 px-4 py-2 text-sm">
                  <span aria-hidden>{ICONO[ev.type]}</span>
                  <span className="min-w-0 flex-1">
                    <span className="font-semibold text-white">{ev.player.player.name}</span>{" "}
                    <span className="text-gray-500">
                      {TEXTO[ev.type]} · {nombreEquipo(ev.player.player.teamId)}
                      {ev.type === "RED_CARD" && ev.suspensionGames ? ` · ${ev.suspensionGames} juego(s) de castigo` : ""}
                    </span>
                  </span>
                  <label className="flex items-center gap-1 text-xs text-gray-500">
                    Min
                    <input
                      inputMode="numeric"
                      placeholder="–"
                      aria-label={`Minuto del evento de ${ev.player.player.name}`}
                      value={minutos[ev.id] ?? (ev.minute ? String(ev.minute) : "")}
                      onChange={(e) => setMinutos((p) => ({ ...p, [ev.id]: e.target.value.replace(/\D/g, "").slice(0, 3) }))}
                      onBlur={() => guardarMinuto(ev)}
                      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                      className="h-8 w-12 rounded-md border border-gray-700 bg-gray-900 text-center text-white focus:border-green-500 focus:outline-none"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => borrar(ev.id)}
                    disabled={!!ocupado}
                    className="text-xs font-bold text-red-400 hover:text-red-300 disabled:opacity-40"
                  >
                    Quitar
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <footer className="flex flex-col-reverse gap-2 border-t border-gray-800 px-4 py-4 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={() => onCerrar(cambios)}
            className="rounded-xl border border-gray-700 px-4 py-2.5 text-sm font-bold text-gray-300 hover:border-gray-500 hover:text-white"
          >
            Cerrar
          </button>
          <button
            type="button"
            onClick={guardarMarcador}
            disabled={guardandoMarcador || cargando || !!ocupado || marcadorHome === "" || marcadorAway === ""}
            className="rounded-xl bg-green-600 px-5 py-2.5 text-sm font-black text-white hover:bg-green-500 disabled:opacity-50"
          >
            {guardandoMarcador ? "Guardando…" : `Guardar marcador ${marcadorHome || "–"}–${marcadorAway || "–"} y finalizar`}
          </button>
        </footer>
      </div>
    </div>
  );
}
