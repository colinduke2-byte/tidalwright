// Tidewright: the far coral chain's life table (Phase 12; docs/PHASE12.md section 1). A stub written by task 1.1 so that region.js
// is not edited again: task 1.4 fills `species`, task 2.2 the stations and the big animals. Data only; no home-bound import.
//
// Shape (region.js life(), the package contract's life: { species, birds, pelagicSpots, schools }):
//   species       null: the catalogue by zone kind, as at home; or a list of species group names or ids (species/*) that
//                 decides what spawns, bites, sells and is listed here (task 1.4)
//   birds         null, or the seabird table for the region (birds.js reads the home one while null)
//   pelagicSpots  [{ id, x, y, z, r, life: { bait } }]  landmarks.js lifeSpots shape, region-local metres
//   schools       null, or the schools table (schools.js)
// Task 2.2 may add its own keys beside these (for example stations: [{ id, x, z, depth }] for Manta Rock, and the whale shark
// ground's hours); layout.js SITES names the places.
// The far coral chain's species (task 1.4): the whole far coral group (species/farcoral.js, whatever it holds) and the home
// sea's species that also live on Indo-Pacific reefs and in the open ocean round them. Caribbean, Atlantic, kelp and temperate
// species are left out, so they do not spawn, bite or sell here. Species ids and group names: species/index.js speciesSet.
export const SPECIES = [
  'farcoral',
  // reef fish
  'clownfish', 'bluetang', 'moorishidol', 'lionfish', 'raccoonbutterfly', 'greenchromis', 'coraltrout', 'cleanerwrasse', 'sweetlips',
  'yellowtang', 'unicornfish', 'foxface', 'longnosehawk', 'porcupinefish', 'longhorncowfish', 'cornetfish', 'guineafowlpuffer',
  'mandarinfish', 'reef-puffer', 'reef-boxfish', 'flashlightfish', 'soldierfish', 'flyinggurnard', 'gardeneel', 'seamoth',
  'shrimpfish', 'ghostpipefish', 'batfish', 'glassfish', 'snowflakemoray', 'giantmoray', 'ribboneel', 'seakrait',
  // sharks and rays
  'whitetip', 'tigershark', 'hammerhead', 'zebrashark', 'wobbegong', 'ribbontail', 'guitarfish', 'manta', 'whaleshark',
  // the open ocean and the deep beyond the Edge
  'yellowfin', 'skipjack', 'bigeye', 'narrowbarred', 'gianttrevally', 'bluefintrevally', 'rainbowrunner', 'pilotfish', 'remora',
  'stripedmarlin', 'marlin', 'sailfish', 'spearfish', 'mahi', 'wahoo', 'flyingfish', 'cobia', 'almaco', 'mola', 'oarfish',
  'escolar', 'lancetfish', 'hatchetfish', 'anglerfish', 'viperfish', 'fangtooth', 'nautilus', 'seasnake',
  // invertebrates
  'paintedcrayfish', 'bandedshrimp', 'peacockmantis', 'giantclam', 'tigercowrie', 'geographycone', 'tritontrumpet', 'spanishdancer',
  'chromodoris', 'crownofthorns', 'bluelinckia', 'featherstar', 'pineapplecucumber', 'slatepencil', 'blueringed', 'reefsquid',
  'moonjelly', 'bluedragon', 'tigerprawn',
  // mammals and turtles (watched, never taken)
  'dolphin', 'spinner', 'humpback', 'spermwhale', 'dugong', 'turtle', 'hawksbill', 'loggerhead', 'oliveridley', 'leatherback',
];
export const LIFE = { species: SPECIES, birds: null, pelagicSpots: [], schools: null };
