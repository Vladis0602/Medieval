// Pictures of the Great Works (D-310), drawn like those of the buildings: 60 x 46, ink and flat colour.
// A realm without its own (a random map's) shows the one of its kind.

import { c, LAND, LINE, pictureHtml, SEA, symbols, WAVES } from "./ink.js";
const fill=(k,d)=>`<path ${c(k)} d="${d}"/>`,flat=(k,d)=>`<path ${c(k)} stroke="none" d="${d}"/>`,line=d=>`<path ${LINE} d="${d}"/>`,thin=d=>`<path ${LINE} style="stroke-width:.8" d="${d}"/>`,dark=d=>`<path fill="var(--art-ink)" stroke="none" d="${d}"/>`,disc=(k,x,y,r)=>`<circle cx="${x}" cy="${y}" r="${r}" ${c(k)}/>`;
const goldline=(d,w=1.6)=>`<path ${LINE} style="stroke:var(--art-gold);stroke-width:${w}" d="${d}"/>`;
const cross=(x,y,h=6)=>goldline(`M${x} ${y}v${-h}M${x-2} ${y-h+2}h4`);
const orb=(x,y)=>disc("gold",x,y-1.6,1.4);
const gable=(x,y,w,wall,roof,b,cv)=>fill(b,`M${x} ${y}v${-wall}l${w/2} ${-roof} ${w/2} ${roof}v${wall}z`)+fill(cv,`M${x-1.5} ${y-wall+1}L${x+w/2} ${y-wall-roof-2}l${w/2+1.5} ${roof+3}-1.500 1.500L${x+w/2} ${y-wall-roof+1.2}l${-w/2} ${roof+1.3}z`);
const long=(x,y,w,wall,roof,b,cv)=>fill(b,`M${x} ${y}v${-wall}h${w}v${wall}z`)+fill(cv,`M${x-2} ${y-wall}l4 ${-roof}h${w-4}l4 ${roof}z`);
const box=(k,x,y,w,h)=>fill(k,`M${x} ${y}v${-h}h${w}v${h}z`);
const spire=(k,x,y,w,h)=>fill(k,`M${x-1} ${y}L${x+w/2} ${y-h}l${w/2+1} ${h}z`);
const stone=(x,y,w,h,t,k="steel")=>{const s=w/(2*t-1),top=Array.from({length:t},(_,i)=>`h${s}${i<t-1?`v2.500h${s}v-2.500`:""}`).join("");return fill(k,`M${x} ${y}V${y-h}${top}V${y}z`)};
const arch=(x,y,w,h)=>dark(`M${x} ${y}v${-h}c0-${w*.7} ${w}-${w*.7} ${w} 0v${h}z`);
const slit=(x,y)=>dark(`M${x-.7} ${y}h1.4v4h-1.4z`);
const row=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join("");
const flag=(x,y,k="red")=>line(`M${x} ${y}v-9`)+fill(k,`M${x} ${y-9}l7 2-7 2.500z`);
const tree=(x,y)=>fill("bark",`M${x-1} ${y}v-5h2v5z`)+fill("green",`M${x} ${y-20}c4 3 6 7 5 11-1 5-9 5-10 0-1-4 1-8 5-11z`);
/** a dome on a drum; x centre, y foot of the drum */
const dome=(x,y,w,k="gold",drum=6)=>box("white",x-w/2,y,w,drum)+slit(x-w/4,y-drum+1)+slit(x+w/4,y-drum+1)+fill(k,`M${x-w/2-1} ${y-drum}c0-${w*.55} ${w/2}-${w*.55} ${w/2+1}-${w*.95} 1 ${w*.4} ${w/2+1} ${w*.4} ${w/2+1} ${w*.95}z`)+cross(x,y-drum-w*.85,5);
const round=(x,y,w,k)=>fill(k,`M${x-w/2} ${y}c0-${w*.72} ${w}-${w*.72} ${w} 0z`);
const river=flat("sea","M0 33h60v13H0z")+line("M0 33h60")+thin("M4 41c3-2 5-2 8 0M24 43c3-2 5-2 8 0M46 41c3-2 5-2 8 0");
const rose=(x,y,r)=>disc("blue",x,y,r)+disc("gold",x,y,r*.35)+thin(row(4,i=>{const a=i*Math.PI/4,dx=(Math.cos(a)*r).toFixed(1),dy=(Math.sin(a)*r).toFixed(1);return`M${x-dx} ${(y-dy).toFixed(1)}L${(+x+ +dx).toFixed(1)} ${(+y+ +dy).toFixed(1)}`}));
export const WORKS={
france:LAND+long(28,41,30,16,7,"white","blue")+row(4,i=>arch(35+i*5.5,37,2.6,7))+fill("white","M41 41l8-9 1.500 1.500-6 7.500z")+box("white",9,41,24,24)+box("white",9,20,8.500,14)+box("white",24.500,20,8.500,14)+arch(11.500,17,3.500,6)+arch(27,17,3.500,6)+rose(21,25.500,4.200)+arch(11,41,4,5)+arch(18.500,41,5,6)+arch(27,41,4,5)+line("M9 33.500h24M9 20h24"),
hre:LAND+fill("hide","M0 46c4-9 10-13 18-14h26c8 2 12 7 16 14z")+stone(6,34,44,11,7,"cloth")+gable(16,31,16,14,8,"light","red")+stone(37,34,9,28,2,"cloth")+spire("red",37,6.500,9,5)+slit(41.500,14)+slit(41.500,22)+arch(21,31,5,7)+slit(20,20)+slit(28,20)+flag(10,24,"gold")+arch(28.500,34,0.1,0),
welf:LAND+gable(3,38,20,17,10,"cloth","red")+arch(6,30,3,4)+arch(11.500,30,3,4)+arch(17,30,3,4)+box("steel",31,44,20,10)+line("M29 34h24M29 44h24")+fill("gold","M33 33v-7c-1-4 1-7 4-7h8c-1-6 2-10 6-10 4 0 6 3 5 6l-2 1 .5 3-2.500 1v13h-2.600v-8c-3 1-6 1-9 0l-1 8h-2.600l-.8-6-1 6z")+line("M33.500 24c-4-1-5-6-2-8")+dark("M52 12.500h1.200v1.200H52z")+thin("M46 12c1 3 1 6 0 9M48 11c1 3 1 7 0 11"),
denmark:LAND+long(24,41,32,15,8,"red","bark")+row(5,i=>arch(28+i*5.600,36,2.600,5))+box("red",6,41,9,24)+box("red",19,41,9,24)+spire("steel",6,17,9,14)+spire("steel",19,17,9,14)+box("red",15,41,4,16)+arch(9,24,3,4)+arch(22,24,3,4)+thin("M6 31h22M24 32h32")+arch(8.500,41,4,5)+arch(21.500,41,4,5),
poland:LAND+fill("steel","M-1 46c6-9 14-13 24-13h18c9 1 15 6 20 13z")+long(16,36,28,12,7,"white","green")+box("white",9,36,8,22)+spire("green",9,14,8,9)+box("white",40,36,8,22)+dome(44,14,7,"gold",0)+cross(13,6,4)+arch(11.500,22,3,4)+arch(42.500,22,3,4)+row(3,i=>arch(22+i*6,32,3,5))+fill("wood","M52 40V20h2v20zM50 22l8-3 .6 1.500-8 3z")+line("M57.500 20v6")+box("light",55.500,30,4,4),
hungary:LAND+fill("hide","M-1 40c10-8 18-10 30-10s22 3 32 10z")+box("cloth",8,33,44,15)+row(6,i=>arch(11.500+i*6.800,27,3.600,5))+fill("red","M6 18l4-6h40l4 6z")+stone(21,33,18,24,3,"cloth")+rose(30,17,3.600)+arch(26,33,8,7)+flag(30,10)+river.replace("M0 33","M0 39").replace("M0 33","M0 39").replace("v13H0","v7H0")+thin("M10 43c3-2 5-2 8 0M38 43c3-2 5-2 8 0"),
venice:SEA+flat("sea","M0 32h60v14H0z")+box("red",0,33,18,15)+gable(18,33,24,12,8,"red","light")+box("red",42,33,18,15)+arch(23,33,14,5)+stone(13,33,7,25,2,"red")+stone(40,33,7,25,2,"red")+fill("gold","M27 18c0-3 1-4 3-4s3 1 3 4z")+fill("bark","M16 35c8 5 22 5 31-2l5-4c0 8-4 13-10 14H26c-6-1-9-4-10-8z")+line("M20 39h28")+line("M24 40l-5 6M30 41l-4 5M36 41l-3 5M42 40l-2 6")+thin("M3 24h6M50 24h6M4 41c3-2 5-2 8 0"),
bulgaria:LAND+fill("green","M-1 46c5-12 13-20 22-22h18c9 2 17 10 22 22z")+gable(24,22,12,9,5,"white","red")+cross(30,7,5)+stone(8,36,44,10,8,"cloth")+stone(5,38,8,18,2,"cloth")+stone(47,38,8,18,2,"cloth")+stone(24,42,12,19,3,"cloth")+arch(27.500,42,5,7)+slit(9,26)+slit(51,26)+fill("steel","M26 42h8l5 4H21z"),
byzantium:LAND+box("light",0,27,60,14)+thin("M0 23h60M0 18h60")+stone(0,16,60,3,12,"light")+row(3,i=>stone(4+i*21,30,10,25,3,"light")+flat("red",`M${4+i*21} 20h10v2H${4+i*21}zM${4+i*21} 13h10v2H${4+i*21}z`)+arch(7.500+i*21,12,3,2))+stone(-2,37,64,9,13,"white")+row(3,i=>stone(14.500+i*21,37,8,14,2,"white"))+flat("sea","M0 38h60v8H0z")+line("M0 38h60")+thin("M8 42h8M28 43h8M46 41h8"),
england:SEA+river+row(5,i=>fill("steel",`M${1+i*13} 44l2-12h7l2 12z`))+box("steel",-1,32,62,8)+row(4,i=>fill("sky",`M${10+i*13} 33c0-7 6-7 6 0z`))+line("M0 24h60")+gable(2,24,9,8,5,"white","red")+gable(11,24,8,10,6,"cloth","bark")+stone(20,24,10,16,3)+arch(23,24,4,5)+gable(31,24,12,9,8,"white","blue")+cross(37,7,4)+gable(44,24,8,9,6,"light","red")+gable(52,24,8,7,5,"white","bark")+thin("M4 19h5M13 18h4M46 19h4"),
castile:LAND+long(6,40,48,14,7,"light","red")+row(3,i=>arch(9+i*5,40,3.500,6))+row(3,i=>arch(39+i*5,40,3.500,6))+box("light",23,40,14,24)+fill("red","M21 17l9-7 9 7z")+arch(27,40,6,8)+disc("white",30,23,4.500)+flat("red","M29 19.500h2v7h-2zM26.500 22h7v2h-7z")+thin("M8 30h14M38 30h14")+fill("bark","M3 45h9v-1.500H3zM4 45v-6h1v6z")+cross(30,10,5),
aragon:LAND+stone(2,41,56,19,9,"cloth")+[5,20,35,50].map(x=>fill("cloth",`M${x-3} 42V19h11v23z`)+stone(x-3,19,11,4,3,"cloth")).join("")+stone(24,42,12,31,3,"light")+slit(30,16)+`<path ${c("ink")} d="M26.500 42v-9c0-1-1-2-1-4 0-6 9-6 9 0 0 2-1 3-1 4v9z"/>`+thin("M24 24h12M4 26h7M43 26h7")+flag(30,11,"gold"),
portugal:LAND+box("light",18,42,24,24)+rose(30,25,5)+arch(25.500,42,9,7)+stone(6,42,14,32,3,"light")+stone(40,42,14,32,3,"light")+arch(9,20,3,4)+arch(14,20,3,4)+arch(43,20,3,4)+arch(48,20,3,4)+line("M6 24h14M40 24h14M18 18h24")+cross(30,18,6),
almohads:LAND+long(26,41,34,10,5,"white","red")+row(4,i=>arch(31+i*7,41,4,5))+box("hide",11,42,16,30)+stone(11,12,16,3,4,"hide")+box("hide",15,10,8,6)+round(19,4.500,7,"light")+goldline("M19 .5v-2",1)+thin("M14 17h10v7H14zM14 27h10v7H14zM14 17l10 7M24 17l-10 7M14 27l10 7M24 27l-10 7")+arch(17.500,42,3,3)+tree(52,31),
sicily:LAND+box("light",2,40,56,18)+row(8,i=>arch(5+i*6.700,34,3.400,6))+stone(2,22,56,3,11,"light")+box("light",5,24,12,14)+box("light",43,24,12,14)+round(11,10,10,"red")+round(49,10,10,"red")+box("light",22,22,16,8)+round(30,14,15,"gold")+cross(30,4,4)+fill("blue","M8 45c6-3 12 2 18-1l1-5c-6 3-12-2-18 1z")+goldline("M9 42.500c6-2 11 2 17-.5",1)+tree(55,45),
sweden:LAND+long(20,41,36,18,9,"red","green")+row(5,i=>arch(25+i*6,37,3,9))+box("red",5,41,8,28)+box("red",16,41,8,28)+spire("green",5,13,8,14)+spire("green",16,13,8,14)+box("red",13,41,3,20)+spire("green",37,14,5,11)+arch(7.500,20,3,4)+arch(18.500,20,3,4)+arch(12.500,41,4,6),
novgorod:SEA+river+box("white",36,20,20,9)+dome(46,11,8,"gold",3)+dome(39,12,5,"steel",3)+dome(53,12,5,"steel",3)+row(5,i=>fill("bark",`M${3+i*13} 46V27h3v19z`)+line(`M${4+i*13} 34l6-7M${4+i*13} 34l-6-7`))+fill("wood","M-1 28v-5h62v5z")+line("M0 18h60")+thin(row(11,i=>`M${2+i*5.700} 18v5`))+fill("wood","M1 23V12h9v11z")+fill("bark","M-1 13l6.500-6 6.500 6z"),
kiev:LAND+stone(-6,42,72,15,15,"wood")+box("cloth",15,43,30,26)+stone(15,18,30,4,7,"cloth")+box("white",24,15,12,7)+round(30,8,12,"gold")+cross(30,1.500,3)+fill("gold","M23 43V31c0-9 14-9 14 0v12z")+line("M30 25v18")+thin("M23 33h14M23 38h14M17 24h5M38 24h5M17 34h4M39 34h4"),
vladimir:LAND+box("white",9,42,42,22)+row(4,i=>fill("white",`M${9+i*10.500} 21c0-6 10.500-6 10.500 0z`)+arch(12.500+i*10.500,33,3,7))+line("M9 27h42")+dome(30,16,11,"gold",5)+dome(17,17,7,"gold",4)+dome(43,17,7,"gold",4)+arch(27,42,6,6)+thin("M19.500 21v21M30 21v14M40.500 21v21"),
scotland:LAND+flat("hill","M0 34c12-16 22-18 34-12 10-4 18 4 26 10v14H0z")+long(20,42,36,14,8,"steel","bark")+row(5,i=>arch(25+i*6,37,3,6))+box("steel",7,42,14,27)+stone(7,15,14,3,3)+arch(10,24,3,5)+arch(15,24,3,5)+arch(11,42,6,8)+cross(47,20,5)+thin("M7 28h14"),
norway:SEA+flat("hide","M0 24L12 6l8 9L33 2l12 14 6-6 10 14z")+flat("white","M9 11l3-5 4 4-3 2zM28 7l5-5 5 6-5 1z")+flat("hill","M0 26h60v10H0z")+gable(3,36,17,8,12,"bark","green")+gable(22,36,17,8,12,"bark","green")+gable(41,36,17,8,12,"bark","green")+arch(7,36,9,4)+arch(26,36,9,4)+arch(45,36,9,4)+WAVES+fill("wood","M22 37c4 4 13 4 18 0l3-6c1 6-2 11-6 12H27c-4-1-7-7-8-12z"),
lombard_league:LAND+gable(3,26,13,11,6,"light","red")+box("red",18,26,8,20)+fill("bark","M17 6l5-4 5 4z")+gable(28,26,12,9,6,"cloth","red")+gable(44,26,13,11,6,"light","red")+flat("sea","M-1 46L20 27h20l21 19z")+line("M20 27L-1 46M40 27l21 19M0 27h60")+fill("steel","M36 31h9v-2c-3-3-6-3-9 0z")+fill("bark","M15 36h24l-3 7H19z")+box("light",20,36,6,4)+box("cloth",27,36,7,5)+line("M39 36l10-14")+thin("M10 42h5M44 40h5"),
genoa:SEA+flat("sky","M0 0h60v46H0z")+fill("hide","M-1 46c3-8 9-11 18-11h11c6 2 9 6 11 11z")+stone(12,36,16,14,3,"light")+stone(14,22,12,10,3,"light")+stone(16,12,8,6,2,"light")+fill("gold","M20 7c-3-2-1-4 0-7 2 3 3 5 0 7z")+slit(20,15)+slit(20,26)+WAVES+fill("white","M42 12h12c2 5 2 10 0 14H42c-2-4-2-9 0-14z")+flat("red","M47 12.500h2v13h-2zM41 18h14v2H41z")+line("M48 26v7")+fill("bark","M37 32c6 2 14 2 21-1-1 6-3 9-6 10h-9c-3-1-5-5-6-9z"),
papal_states:LAND+long(4,41,52,15,6,"cloth","red")+row(4,i=>arch(7+i*4.700,41,3,7))+row(4,i=>arch(37+i*4.700,41,3,7))+box("cloth",24,41,12,20)+box("cloth",25.500,21,9,7)+fill("red","M24 14l6-9 6 9z")+cross(30,6,5)+arch(26.500,41,7,9)+disc("white",30,25,3.500)+flat("blue","M29.300 22.500h1.400v5h-1.400zM27.500 24.300h5v1.400h-5z")+thin("M5 31h18M37 31h18"),
galicia_volhynia:LAND+box("white",12,42,36,24)+row(3,i=>fill("white",`M${12+i*12} 19c0-7 12-7 12 0z`)+arch(16.500+i*12,31,3,7)+arch(16.500+i*12,42,3,5))+thin("M24 19v23M36 19v23M12 24h36")+dome(30,15,13,"green",5)+tree(5,41)+tree(55,41),
chernigov:LAND+stone(-2,45,64,8,15,"wood")+box("white",18,38,24,18)+row(3,i=>fill("white",`M${18+i*8} 21c0-5 8-5 8 0z`)+arch(20.700+i*8,32,2.600,6))+dome(30,17,9,"blue",4)+gable(3,38,12,8,6,"light","bark")+gable(45,38,12,8,6,"light","bark")+arch(27.500,45,5,5),
serbia:LAND+flat("green","M0 30c10-18 20-20 30-14 10-8 22 0 30 12v18H0z")+long(16,42,34,14,7,"white","red")+box("white",26,24,14,9)+round(33,15,15,"red")+cross(33,5,4)+arch(20,38,3,6)+arch(41,38,3,6)+arch(30,42,6,8)+box("light",5,42,9,17)+fill("red","M3.500 25l6-6 6 6z")+slit(9.500,29)+tree(55,42),
croatia:LAND+flat("sky","M0 0h60v46H0z")+fill("steel","M-1 46L6 34l8-4 5-10 24-3 8 8 10 21z")+thin("M12 38l5-6M26 34l3-6M42 36l4-7M20 42l3-4")+stone(10,32,38,8,7,"light")+stone(17,28,10,16,2,"light")+stone(33,26,12,20,3,"light")+arch(27.500,32,4,5)+slit(22,17)+slit(39,12)+flag(39,6),
leon:LAND+box("cloth",3,41,54,17)+row(5,i=>arch(6+i*10.500,41,7,9))+fill("red","M1 24l4-5h50l4 5z")+stone(22,20,14,15,3,"cloth")+arch(25,15,3,4)+arch(30,15,3,4)+thin("M3 29h54")+fill("white","M40 45h13v-9H40z")+thin("M42 38.500h9M42 40.500h9M42 42.500h6")+disc("red",50.500,45,1.800),
bohemia:SEA+river+stone(2,30,9,24,2,"cloth")+arch(4,30,5,6)+spire("red",2,6,9,5)+stone(49,30,9,20,2,"cloth")+arch(51,30,5,6)+box("cloth",-1,34,62,6)+row(4,i=>fill("cloth",`M${6+i*14} 45l1-12h5l1 12-3.500 1.500z`)+fill("sky",`M${13+i*14} 34.500c0-6 5.500-6 5.500 0z`))+line("M0 28h60")+flat("hill","M16 28l9-10h14l8 10z")+gable(27,20,8,6,4,"white","red")+thin("M14 31h4M30 31h4M44 31h4"),
};

const small=(k,s)=>{const bg=WORKS[k].startsWith(LAND)?LAND:SEA;WORKS[k]=bg+`<g transform="translate(30 46) scale(${s}) translate(-30 -46)">${WORKS[k].slice(bg.length)}</g>`};
for(const[k,s]of[["kiev",.9],["sweden",.88],["vladimir",.9],["galicia_volhynia",.9],["croatia",.9],["almohads",.9],["poland",.95],["bulgaria",.96]])small(k,s);
WORKS.novgorod=WORKS.novgorod.replace(dome(46,11,8,"gold",3),dome(46,12,6.5,"gold",3)).replace(dome(39,12,5,"steel",3),dome(39,13,4.5,"steel",2.5)).replace(dome(53,12,5,"steel",3),dome(53,13,4.5,"steel",2.5));

/** The picture a kind of work is shown with where a realm has none of its own. */
const OF_KIND = { cathedral: "france", palace: "hungary", bridge: "england", walls: "byzantium", arsenal: "venice", lodge: "denmark", hospital: "castile", court: "hre" };

/** Every picture as a symbol, for the page's sprite. */
export const workSymbols = () => symbols(Object.fromEntries(Object.entries(WORKS).map(([id, drawing]) => [`work_${id}`, drawing])));

/** The picture of a realm's Great Work. @param {string} realmId @param {string} kind */
export function workPicture(realmId, kind) {
  const id = Object.hasOwn(WORKS, realmId) ? realmId : OF_KIND[kind];
  return pictureHtml(id && `work_${id}`);
}
