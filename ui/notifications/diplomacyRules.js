// Notices about diplomacy and trade (M10, D-145), a part of the rules in rules.js. Pure functions of
// an event, the player's realm and the namers. What waits for an answer opens its page.

const DIP = { go: "diplomacy" };
const TRADE = { go: "trade" };
const make = (level) => (icon, title, text, extra = {}) => ({ level, icon, title, text, ...extra });
const [urgent, news, info] = ["urgent", "news", "info"].map(make);

const goods = (g) => Object.entries(g ?? {}).map(([r, v]) => `${Math.round(v).toLocaleString("en-US")} ${r}`).join(", ");
const listed = (names) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);
/** The other one of a pair, or null when the player has no part in it. */
const other = (a, b, me) => (a === me ? b : b === me ? a : null);

const KINDS = { peace: "peace", alliance: "an alliance", trade: "a trade" };
const WHY = {
  defensiveCallAnswered: "defending an ally", offensiveCallAnswered: "joining an ally's war", defensiveCallDeclined: "leaving an ally without help",
  separatePeace: "a separate peace", oathBroken: "breaking an oath", formerAllyAttacked: "attacking a former ally",
  captiveReleased: "releasing a captive", contractKept: "keeping a contract",
};

export const DIPLOMACY_RULES = {
  WarDeclared(p, me, n) {
    const foe = other(p.a, p.b, me);
    if (!foe) return news("swords", `${n.realm(p.a)} at war with ${n.realm(p.b)}`, p.cause === "callToArms" ? `Called to arms by ${n.realm(p.caller)}.` : "", DIP);
    if (p.a === me) return news("swords", `You are at war with ${n.realm(foe)}`, p.cause === "callToArms" ? `At the side of ${n.realm(p.caller)}.` : "You declared war.", DIP);
    return urgent("swords", `${n.realm(foe)} declares war on you`, p.cause === "callToArms" ? `At the side of ${n.realm(p.caller)}.` : "Your allies are called to your defence.", { pause: true, ...DIP });
  },
  PeaceMade(p, me, n) {
    const foe = other(p.a, p.b, me);
    if (!foe) return news("hand", `${n.realm(p.a)} and ${n.realm(p.b)} make peace`, "", DIP);
    return news("hand", `Peace with ${n.realm(foe)}`, "A truce holds now. Armies in each other's land go home.", DIP);
  },
  CalledToArms(p, me, n) {
    if (p.to !== me) return null;
    return urgent("bell", `${n.realm(p.from)} calls you to arms`, p.defensive ? `${n.realm(p.enemy)} has attacked. Not answering costs you trust.` : `Against ${n.realm(p.enemy)}. You are free to decline.`, { pause: true, ...DIP });
  },
  CallToArmsAnswered(p, me, n) {
    return p.from === me ? news("swords", `${n.realm(p.to)} joins your war`, `Against ${n.realm(p.enemy)}.`, DIP) : null;
  },
  CallToArmsDeclined(p, me, n) {
    if (p.from === me) return news("bell", `${n.realm(p.to)} doesn't join your war`, p.reason === "noAnswer" ? "There was no answer." : "Your call was declined.", DIP);
    return p.to === me && p.reason === "noAnswer" ? news("bell", "A call to arms went unanswered", `${n.realm(p.from)} waited for you in vain.`, DIP) : null;
  },
  ProposalMade(p, me, n) {
    if (p.to !== me) return null;
    return news({ peace: "hand", alliance: "shield", trade: "scales" }[p.kind], `${n.realm(p.from)} offers ${KINDS[p.kind]}`, "It waits for your answer.", p.kind === "trade" ? TRADE : DIP);
  },
  ProposalClosed(p, me, n) {
    const go = p.kind === "trade" ? TRADE : DIP;
    if (p.from === me && p.reason !== "withdrawn") return info("hand", `No to ${KINDS[p.kind]}`, p.reason === "lapsed" ? `${n.realm(p.to)} didn't answer in time.` : `${n.realm(p.to)} declined.`, go);
    return p.to === me && p.reason === "lapsed" ? info("hand", `An offer has lapsed`, `${n.realm(p.from)} offered ${KINDS[p.kind]}.`, go) : null;
  },
  AllianceFormed(p, me, n) {
    if (p.members.includes(me)) return news("shield", `Allied with ${listed(p.members.filter((r) => r !== me).map(n.realm))}`, "You share sight and supply, and can trade.", DIP);
    return news("shield", "A new alliance", `${listed(p.members.map(n.realm))}.`, DIP);
  },
  AllianceJoined(p, me, n) {
    if (p.realm === me) return news("shield", "You have joined an alliance", `With ${listed(p.members.filter((r) => r !== me).map(n.realm))}.`, DIP);
    return news("shield", p.members.includes(me) ? `${n.realm(p.realm)} joins your alliance` : `${n.realm(p.realm)} joins an alliance`, `Now ${listed(p.members.map(n.realm))}.`, DIP);
  },
  AllianceLeft(p, me, n) {
    const how = p.cause === "expelled" ? "expelled" : "left";
    if (p.realm === me) return news("shield", how === "expelled" ? "You are expelled from your alliance" : "You have left your alliance", "A truce with your former allies holds now.", DIP);
    if (p.cause === "eliminated") return null; // the fall of the realm is news enough
    return news("shield", how === "expelled" ? `${n.realm(p.realm)} is expelled from its alliance` : `${n.realm(p.realm)} leaves its alliance`, "", DIP);
  },
  AllianceNoticeGiven(p, me, n) {
    if (p.realm === me || !p.allies.includes(me)) return null;
    return news("shield", `${n.realm(p.realm)} will leave your alliance`, p.oathBroken ? "It breaks its oath while an ally is under attack." : "It has given notice.", DIP);
  },
  ExpelVote(p, me, n) {
    if (p.target === me) return news("shield", `${n.realm(p.realm)} votes to expel you`, `${p.votes} of ${p.needed} votes needed.`, DIP);
    return p.realm !== me && p.allies.includes(me) ? news("shield", `A vote to expel ${n.realm(p.target)}`, `${n.realm(p.realm)} has voted: ${p.votes} of ${p.needed} needed.`, DIP) : null;
  },
  TrustChanged(p, me) {
    if (p.realm !== me || !p.change) return null;
    return info(p.change > 0 ? "up" : "warning", `Your trust ${p.change > 0 ? "rises" : "falls"} to ${Math.round(p.trust)}`, WHY[p.reason] ? `For ${WHY[p.reason]}.` : "", DIP);
  },
  TradeAgreed(p, me, n) {
    const partner = other(p.from, p.to, me);
    return partner ? info("scales", `Trade agreed with ${n.realm(partner)}`, p.days ? `A contract for ${p.days} ${p.days === 1 ? "day" : "days"}.` : "The goods are on the way.", TRADE) : null;
  },
  ShipmentDelivered(p, me, n) {
    return p.to === me ? info("scales", `Goods from ${n.realm(p.from)}`, `${goods(p.goods)}.`, TRADE) : null;
  },
  ShipmentMissed(p, me, n) {
    const partner = other(p.from, p.to, me);
    if (!partner) return null;
    return news("scales", `A shipment with ${n.realm(partner)} was missed`, p.short.includes(me) ? "You didn't have the goods." : "They didn't have the goods.", TRADE);
  },
  TradeSuspended(p, me, n) {
    const partner = other(p.from, p.to, me);
    return partner ? news("scales", `Trade with ${n.realm(partner)} is suspended`, "The route is cut. It goes on when there is a way again.", TRADE) : null;
  },
  TradeResumed(p, me, n) {
    const partner = other(p.from, p.to, me);
    return partner ? info("scales", `Trade with ${n.realm(partner)} goes on`, "There is an open route again.", TRADE) : null;
  },
  TradeEnded(p, me, n) {
    const partner = other(p.from, p.to, me);
    if (!partner || p.realm === me) return null;
    const why = { completed: "It has run its course.", cancelled: `${n.realm(partner)} ended it.`, allianceOver: "You are no longer allies." }[p.reason] ?? "";
    return info("scales", `Contract with ${n.realm(partner)} over`, why, TRADE);
  },
};
