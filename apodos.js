// =========================================================
// APODOS.JS — Para que "Santi Pérez" y "Santiago Pérez" sean la misma tarjeta
//
// A la izquierda el apodo, a la derecha los nombres que puede ser. Para
// agregar uno, sumá un renglón (sin acentos y en minúscula).
// La usa la página del cliente: si no encuentra lo que escribió, prueba con
// los nombres parecidos.
// =========================================================
'use strict';

const APODOS = Object.fromEntries(`
adri: adrian adriana
agos: agostina agustina agustin
agus: agustin agustina
ailu: ailen
albert: alberto
ale: alejandro alejandra alejo alexis
alejo: alejandro
andre: andrea andres
andresito: andres
andy: andres andrea
anto: antonella antonio antonela
ari: ariel ariana ariadna
barbi: barbara
bauti: bautista
belu: belen
benja: benjamin
beto: alberto roberto
bren: brenda
brendi: brenda
cami: camila camilo
caro: carolina
cata: catalina
ceci: cecilia
celes: celeste
charly: carlos
clau: claudia claudio
coti: constanza
cris: cristian cristina christian
cristian: christian
dami: damian
dani: daniel daniela
debi: debora
diegui: diego
edu: eduardo
eli: elias eliana elizabeth elisa
emi: emiliano emilia emilio emiliana
emma: emmanuel emanuel
emanuel: emmanuel
eri: erica erika
euge: eugenia eugenio
exe: exequiel ezequiel
eze: ezequiel exequiel
fabi: fabian fabiana fabio
facu: facundo
fede: federico federica
feli: felipe felicitas
fer: fernando fernanda
flor: florencia
flopi: florencia
fran: francisco franco francisca
francis: francisco francisca
gabi: gabriel gabriela
gasti: gaston
ger: german gerardo geronimo
gero: geronimo jeronimo
gian: gianluca gianfranco giancarlo
gisel: gisela
gise: gisela giselle
gon: gonzalo
gonza: gonzalo
guada: guadalupe
gus: gustavo
guille: guillermo guillermina
igna: ignacio
nacho: ignacio
ivi: ivana
jere: jeremias
jero: jeronimo geronimo
jesi: jesica jessica
jesica: jessica yesica
joaco: joaquin
joa: joaquin joaquina
jona: jonathan jonatan jonas
jonatan: jonathan
jor: jorge
jorgito: jorge
josefi: josefina
juli: julian julia julieta juliana julio
juanchi: juan
juani: juan-ignacio juan
juanma: juan-manuel juan-martin juan
juampi: juan-pablo juan-pedro juan
juancito: juan
juanjo: juan-jose juan
juancru: juan-cruz juan
kari: karina
lau: laura lautaro
lauta: lautaro
lean: leandro
leo: leonardo leonel leandro
leito: leandro leonardo
lisan: lisandro
lolo: lorenzo
lore: lorena lorenzo
lu: lucia luciana lucila luz lucas luciano
luca: lucas
luchi: lucia luciano luciana lucila
lucho: luciano luis
luli: lucia luciana lucila
luqui: lucas
luquitas: lucas
luisito: luis
maca: macarena
magui: magali magdalena
male: malena
manu: manuel manuela
manolo: manuel
mar: marina mariana maria marcela martina
marce: marcelo marcela
mari: maria mariana marina mariela maria-jose
mati: matias
mauri: mauricio mauro
maxi: maximiliano maximo
mayco: maico michael
meli: melina melisa melissa
mel: melina melisa melissa
mica: micaela
mili: milagros milena
mile: milena
miguelito: miguel
moni: monica
nahue: nahuel
nati: natalia
nico: nicolas nicole
noe: noelia
nehue: nehuen
orne: ornella
pablito: pablo
pame: pamela
pao: paola
pato: patricio patricia
patri: patricia patricio
pau: paula paulina
pedrito: pedro
pepe: jose
pili: pilar
rafa: rafael rafaela
rama: ramiro
rami: ramiro
ro: rocio rodrigo romina
rochi: rocio
rodri: rodrigo
romi: romina
ricky: ricardo
richard: ricardo
robert: roberto
sabri: sabrina
sami: samuel samanta
santi: santiago santino
seba: sebastian
sebas: sebastian
sergi: sergio
sofi: sofia
sol: soledad
sole: soledad
stefi: stefania estefania
tami: tamara
tati: tatiana
tefi: estefania stefania
teo: teodoro mateo
thiago: tiago
tincho: martin
tin: martin valentin agustin
toni: antonio
tony: antonio
tomi: tomas
tom: tomas
valen: valentin valentina valentino
vale: valeria valentina valentin
vani: vanesa vanessa
vane: vanesa vanessa
vero: veronica
vicky: victoria
vicki: victoria
vic: victoria victor
wally: walter
yami: yamila yamil
yani: yanina
yesi: yesica
zai: zaira
`.trim().split('\n').map(r => { const [apodo, nombres] = r.split(': '); return [apodo, nombres.split(' ')]; }));

// Más nombres completos, para reconocer cuando alguien escribe uno cortado
// ("exeq", "santia") y para no confundir dos que empiezan igual (Juan y Juana).
const COMPLETOS = new Set([...Object.values(APODOS).flat().filter(n => !n.includes('-')), ...`
abel abigail abril adolfo agustina aldana alma amalia amanda ambar amparo ana analia angel angela angeles antonia
araceli armando arturo aurora axel azul bernardo bianca brian bruno candela carla carmen cecilio celina cesar
cintia clara constantino cruz dante delfina denis diana dimas dolores dylan efrain elena elsa elvira enrique enzo
ernesto esteban ester estela eva evelyn fatima faustino fausto felix fermin fiorella franca gael giovanni gloria
graciela gregorio guido hector helena hernan hilario horacio hugo ian ignacia ines irene irina isabel isabella
isaias ivan ivo jacinto javier jazmin jimena joel jose josue juan juana julieta justina justo karen kevin lara
lautaro leila leticia lidia liliana lola lourdes luana ludmila luis luisa luz magdalena maite malena marcos margarita
maria mariano marta matilde mauro maximo mercedes mia miguel miranda miriam mirta morena nadia nahir nehuen nelson
nestor nora norberto norma octavio olga olivia omar oriana oscar osvaldo pablo paul paz pedro priscila ramon raquel
raul rene renata renzo ricardo rita rosa rosario ruben ruth salvador samuel santos sara saul selena sergio silvana
silvia simon susana tadeo teresa thiago tobias ulises uma uriel valentina valerio vicente violeta virginia walter
ximena yago yolanda zoe
`.trim().split(/\s+/)]);

// Todas las formas de escribir un nombre, de la más a la menos probable:
//   "santi"    → santi, santiago, santino   (apodo)
//   "santiago" → santiago, santi            (al revés: así lo anotaste vos)
//   "exeq"     → exeq, exequiel             (cortado, desde 3 letras)
function nombresParecidos(nombre) {
  const otros = Object.keys(APODOS).filter(a => APODOS[a].includes(nombre));
  const cortados = [];
  if (nombre.length > 2 && !COMPLETOS.has(nombre)) cortados.push(...[...COMPLETOS].filter(n => n.startsWith(nombre)));
  // Un nombre entero no es el corte de otro: "Juana" no puede dar la tarjeta de "Juan"
  if (COMPLETOS.has(nombre)) for (let n = nombre.length - 1; n > 2; n--) {
    const corto = nombre.slice(0, n);
    if (!COMPLETOS.has(corto)) cortados.push(corto);
  }
  return [...new Set([nombre, ...(APODOS[nombre] || []), ...otros, ...cortados])].map(n => n.replace(/-/g, ' '));
}
