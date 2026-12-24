// Raids on trade at sea (stage 2 of the naval layer, D-192). Every hour a raiding fleet takes a
// share of each hostile cargo in its zone: its ships' raidShare added up, all raiders there together
// at most raidShareMax. Its realm keeps raidKept of it, the rest is lost. One zone takes from a
// cargo only once. A cargo is hostile if the raider is at war with a realm at either end of the
// trade and allied with neither. Numbers: ships.json fleet.
//
//   An event for every cargo would flood the log: a fleet reports its first catch at once, then what
//   it took every raidReportHours, and what is left when it stops raiding.

import { allied, atWar } from "./diplomacy.js";
import { fleetsIn, seaBattleOf } from "./fleets.js";
import { MS_PER_HOUR } from "./time.js";

/** The zone a cargo is in now, or null. */
export const cargoZone = (shipment, time) => shipment.sail?.find((s) => s.from <= time && time < s.to)?.zone ?? null;

/** The realm that suffers if `raider` takes from this cargo, or null if it isn't hostile. */
export function raidVictim(state, raider, { from, to }) {
  if ([from, to].some((r) => r === raider || allied(state, r, raider))) return null;
  return [to, from].find((r) => atWar(state, raider, r)) ?? null;
}

/** The share of a cargo a fleet takes. */
export const raidShare = (rules, fleet) => Math.min(rules.sea.fleet.raidShareMax, Object.entries(fleet.ships).reduce((s, [id, n]) => s + rules.sea.units[id].raidShare * n, 0));

/** Economy-tick system: raiding fleets take from what passes. */
export function seaRaidTick(draft, ctx) {
  if (!ctx.world) return;
  const cargoes = {};
  for (const s of Object.values(draft.shipments)) {
    const zone = cargoZone(s, draft.time);
    if (zone && !s.raided.includes(zone)) (cargoes[zone] ??= []).push(s);
  }
  const { raidShareMax, raidKept } = ctx.rules.sea.fleet;
  for (const zone of Object.keys(cargoes).sort()) {
    const raiders = fleetsIn(draft, zone).filter((f) => f.task === "raid" && !seaBattleOf(draft, f.id));
    for (const cargo of raiders.length ? cargoes[zone] : []) {
      const takers = raiders.map((f) => ({ f, victim: raidVictim(draft, f.owner, cargo), share: raidShare(ctx.rules, f) })).filter((x) => x.victim && x.share > 0);
      const wanted = takers.reduce((s, x) => s + x.share, 0);
      if (!wanted) continue;
      const before = { ...cargo.goods };
      for (const { f, victim, share } of takers) {
        const part = (share * Math.min(wanted, raidShareMax)) / wanted;
        f.prizes ??= { by: {}, reportedAt: null };
        const taken = (f.prizes.by[victim] ??= {});
        for (const [r, n] of Object.entries(before)) {
          cargo.goods[r] -= n * part;
          taken[r] = (taken[r] ?? 0) + n * part;
          const { resources } = draft.realms[f.owner];
          resources[r] = (resources[r] ?? 0) + n * part * raidKept;
        }
      }
      cargo.raided.push(zone);
    }
  }
  for (const f of Object.values(draft.fleets)) report(draft, ctx, f);
}

/** Tell both sides what a fleet took, now and then. */
function report(draft, ctx, f) {
  if (!f.prizes) return;
  const { raidReportHours, raidKept } = ctx.rules.sea.fleet;
  const { by, reportedAt } = f.prizes;
  const raiding = f.task === "raid" && !f.move && Object.hasOwn(ctx.world.seas.zones, f.at);
  const due = reportedAt === null || draft.time - reportedAt >= raidReportHours * MS_PER_HOUR;
  if (raiding && !due) return;
  for (const victim of Object.keys(by).sort()) {
    const kept = Object.fromEntries(Object.entries(by[victim]).map(([r, n]) => [r, n * raidKept]));
    ctx.emit("GoodsRaided", { by: f.owner, realm: victim, fleetId: f.id, zoneId: f.at, goods: by[victim], kept });
  }
  if (!raiding) f.prizes = null;
  else if (Object.keys(by).length) f.prizes = { by: {}, reportedAt: draft.time };
}
