// Which side of a battle a realm is on.

/** The side a realm fights on, leading it or beside an ally (D-141), or undefined. */
export const sideOfRealm = (p, me) => ["attacker", "defender"].find((k) => p[k].realm === me || p[k].allies?.includes(me));
/** The side of a sea battle a realm is on, or undefined. */
export const seaSide = (p, me) => ["attacker", "defender"].find((k) => p[k].realms.includes(me));
