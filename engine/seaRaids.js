// Raids on trade at sea (stage 2 of the naval layer, D-192). Every hour a raiding fleet takes a
// share of each hostile cargo in its zone: its ships' raidShare added up, all raiders there together
// at most raidShareMax. Its realm keeps raidKept of it, the rest is lost. One zone takes from a
// cargo only once. A cargo is hostile if the raider is at war with a realm at either end of the
// trade and allied with neither. Numbers: ships.json fleet.
//
//   It also plunders the coast (D-206): every hour it takes coastShare of its raidShare of what each
//   hostile realm's province on its zone produces, however many seas and raiders there are at most
//   coastShare × raidShareMax. The owner never gets that part (engine/economy.js); the raiders keep
//   raidKept of it. Manpower and harbour dues are left alone, and so are independent towns.
//
//   An event for every catch would flood the log: a fleet reports its first at once (from raidReportFrom of a resource on), then what
//   it took every raidReportHours, and what is left when it stops raiding.

import { allied, atWar } from "./diplomacy.js";
import { PLUNDERED, provinceProductionNow } from "./economy.js";
import { fleetsIn, seaBattleOf } from "./fleets.js";
import { MS_PER_HOUR } from "./time.js";
import { isMinor } from "./world.js";

/** The zone a cargo is in now, or null. */
export const cargoZone = (shipment, time) => shipment.sail?.find((s) => s.from <= time && time < s.to)?.zone ?? null;

/** The realm that suffers if `raider` takes from this cargo, or null if it isn't hostile. */
export function raidVictim(state, raider, { from, to }) {
  if ([from, to].some((r) => r === raider || allied(state, r, raider))) return null;
  return [to, from].find((r) => atWar(state, raider, r)) ?? null;
}

/** The share of a cargo a fleet takes. */
export const raidShare = (rules, fleet) => Math.min(rules.sea.fleet.raidShareMax, Object.entries(fleet.ships).reduce((s, [id, n]) => s + rules.sea.units[id].raidShare * n, 0));

/**
 * Who plunders a province from the sea now, and what share of its output they take together.
 * @returns {{share: number, takers: {fleet: any, share: number}[]}}
 */
export function coastPlunder(rules, world, state, pid) {
  const { owner } = state.provinces[pid];
  const zones = world.seas.ofProvince[pid];
  if (!zones || isMinor(owner)) return { share: 0, takers: [] };
  const { coastShare, raidShareMax } = rules.sea.fleet;
  const fleets = Object.values(state.fleets ?? {}).filter((f) => f.task === "raid" && !f.move && zones.includes(f.at) && atWar(state, f.owner, owner) && !seaBattleOf(state, f.id));
  const wanted = fleets.reduce((s, f) => s + raidShare(rules, f), 0);
  if (!wanted) return { share: 0, takers: [] };
  const share = coastShare * Math.min(wanted, raidShareMax);
  return { share, takers: fleets.map((fleet) => ({ fleet, share: (share * raidShare(rules, fleet)) / wanted })) };
}

/** The hostile provinces a fleet of this realm would plunder in a zone. */
export const coastsToPlunder = (world, state, realm, zone) => world.seas.zones[zone].coasts.filter((pid) => !isMinor(state.provinces[pid].owner) && atWar(state, realm, state.provinces[pid].owner));

/** Note what a fleet took from a realm, and give its own realm the part it keeps. */
function take(draft, rules, f, victim, goods) {
  f.prizes ??= { by: {}, reportedAt: null };
  const taken = (f.prizes.by[victim] ??= {});
  const { resources } = draft.realms[f.owner];
  for (const [r, n] of Object.entries(goods)) {
    taken[r] = (taken[r] ?? 0) + n;
    resources[r] = (resources[r] ?? 0) + n * rules.sea.fleet.raidKept;
  }
}

/** Economy-tick system, right after production: raiders get what the plundered coasts lost this tick. */
export function coastRaidTick(draft, { rules, world }) {
  if (!world || !Object.values(draft.fleets).some((f) => f.task === "raid" && !f.move)) return;
  const tickHours = rules.time.economyTickMs / MS_PER_HOUR;
  for (const pid of Object.keys(world.seas.ofProvince).sort()) {
    const { takers } = coastPlunder(rules, world, draft, pid);
    if (!takers.length) continue;
    const made = provinceProductionNow(rules, world, draft, pid, { plundered: false, dues: false });
    for (const { fleet, share } of takers) take(draft, rules, fleet, draft.provinces[pid].owner, Object.fromEntries(PLUNDERED.filter((r) => made[r] > 0).map((r) => [r, made[r] * share * tickHours])));
  }
}

/** Economy-tick system: raiding fleets take from what passes. */
export function seaRaidTick(draft, ctx) {
  if (!ctx.world) return;
  const cargoes = {};
  for (const s of Object.values(draft.shipments)) {
    const zone = cargoZone(s, draft.time);
    if (zone && !s.raided.includes(zone)) (cargoes[zone] ??= []).push(s);
  }
  const { raidShareMax } = ctx.rules.sea.fleet;
  for (const zone of Object.keys(cargoes).sort()) {
    const raiders = fleetsIn(draft, zone).filter((f) => f.task === "raid" && !seaBattleOf(draft, f.id));
    for (const sent of raiders.length ? cargoes[zone] : []) {
      const takers = raiders.map((f) => ({ f, victim: raidVictim(draft, f.owner, sent), share: raidShare(ctx.rules, f) })).filter((x) => x.victim && x.share > 0);
      const wanted = takers.reduce((s, x) => s + x.share, 0);
      if (!wanted) continue;
      // States share their shipments: a plundered one is replaced, never changed (D-271).
      const cargo = (draft.shipments[sent.id] = { ...sent, goods: { ...sent.goods }, raided: [...sent.raided, zone] });
      const before = { ...cargo.goods };
      for (const { f, victim, share } of takers) {
        const part = (share * Math.min(wanted, raidShareMax)) / wanted;
        for (const [r, n] of Object.entries(before)) cargo.goods[r] -= n * part;
        take(draft, ctx.rules, f, victim, Object.fromEntries(Object.entries(before).map(([r, n]) => [r, n * part])));
      }
    }
  }
  for (const f of Object.values(draft.fleets)) report(draft, ctx, f);
}

/** Tell both sides what a fleet took, now and then. */
function report(draft, ctx, f) {
  if (!f.prizes) return;
  const { raidReportHours, raidReportFrom, raidKept } = ctx.rules.sea.fleet;
  const { by, reportedAt } = f.prizes;
  const raiding = f.task === "raid" && !f.move && Object.hasOwn(ctx.world.seas.zones, f.at);
  const worth = (goods) => Object.values(goods).some((n) => n >= raidReportFrom);
  const due = reportedAt === null ? Object.values(by).some(worth) : draft.time - reportedAt >= raidReportHours * MS_PER_HOUR;
  if (raiding && !due) return;
  for (const victim of Object.keys(by).filter((v) => worth(by[v])).sort()) {
    const kept = Object.fromEntries(Object.entries(by[victim]).map(([r, n]) => [r, n * raidKept]));
    ctx.emit("GoodsRaided", { by: f.owner, realm: victim, fleetId: f.id, zoneId: f.at, goods: by[victim], kept });
  }
  if (!raiding) f.prizes = null;
  else if (Object.keys(by).length) f.prizes = { by: {}, reportedAt: draft.time };
}
