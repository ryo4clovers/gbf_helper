// Public IDs and draft rewards. See calculator-current-spec.md for sources and discrepancies.
export const CROSS_FATE_EPISODES: Readonly<Record<string, readonly [string, string]>> = {
  "26001": ["3030009000", "3030004000"], // Gayne / Helnar
  "26002": ["3030002000", "3020017000"], // Mishra / Zehek
  "26003": ["3030005000", "3020006000"], // Katalina / Farrah
  "26004": ["3030001000", "3040004000"], // Therese (Event) / De La Fille
  "26005": ["3020018000", "3020013000"], // Rosamia / Walder
  "26006": ["3030017000", "3020008000"], // Danua / Anna
  "26007": ["3030024000", "3040002000"], // Keehar / Aletheia
  "26008": ["3030016000", "3030003000"], // Jessica (Event) / Alec
  "26009": ["3030015000", "3020020000"], // Aliza (Event) / Feather
  "26010": ["3030006000", "3020000000"], // Io / Ryan
  "26011": ["3040006000", "3020016000"], // Yuel / Mary
  "26012": ["3040019000", "3030021000"], // Arulumaya / Sara (Event)
  "26013": ["3030022000", "3020026000"], // Jin (Event) / Leonora
  "26014": ["3040010000", "3030053000"], // Charlotta / Baotorda
  "26015": ["3020031000", "3030019000"], // Lowain / Vira
  "26016": ["3030026000", "3030043000"], // Selfira (Event) / Mimlemel
  "26017": ["3030007000", "3030046000"], // Eugen / Carren
  "26018": ["3020019000", "3030012000"], // Stan / Ange
  "26019": ["3020029000", "3030023000"], // Suframare / Elmott
  "26020": ["3030034000", "3040002000"], // Teena / Aletheia
  "26021": ["3040012000", "3030018000"], // Metera / Sutera
  "26022": ["3030045000", "3030036000"], // Mariah / Arusha
  "26023": ["3030076000", "3030064000"], // Sahli Lao / Milleore
  "26024": ["3030068000", "3030067000"], // Mary (SR) / Syr (Event)
  "26025": ["3040006000", "3040044000"], // Yuel / Societte
  "26026": ["3030074000", "3030073000"], // Ceylan (Event) / Pengy (Event)
  "26027": ["3040023000", "3030047000"], // Lancelot / Vane (Event)
  "26028": ["3020037000", "3030102000"], // Vanzza / Jasmine (SR)
  "26029": ["3040029000", "3040028000"], // Vaseraga / Zeta
  "26030": ["3040027000", "3040071000"], // Anila / Andira
  "26031": ["3030053000", "3020048000"], // Baotorda / Bridgette
  "26032": ["3040008000", "3040048000"], // Sarunan / Sarunan (Dark)
  "26033": ["3020027000", "3020005000"], // Garma / Deliford
  "26034": ["3040049000", "3020032000"], // Silva / Camieux
  "26035": ["3030038000", "3040013000"], // Juri (Event) / Seruel
  "26036": ["3040003000", "3040005000"], // Nezahualpilli / Lady Grey
  "26037": ["3020031000", "3030037000"], // Lowain / Farrah (SR)
  "26038": ["3030059000", "3020019000"], // Zaja / Stan
  "26039": ["3030122000", "3040024000"], // Redluck / Sophia
  "26040": ["3020045000", "3030102000"], // Pavidus / Jasmine (SR)
  "26041": ["3020034000", "3040074000"], // Barawa / Catherine
  "26042": ["3030127000", "3020044000"], // Sen / Dante
  "26043": ["3040076000", "3030043000"], // Aoidos / Mimlemel
  "26044": ["3040057000", "3020056000"], // Vania / Thelonim
  "26045": ["3030013000", "3020052000"], // Lamretta / Lamretta (R)
  "26046": ["3040029000", "3020057000"], // Vaseraga / Rosine
  "26047": ["3020059000", "3040081000"], // Chloe / Korwa
  "26048": ["3040049000", "3030155000"], // Silva / Cucouroux
  "26049": ["3040045000", "3020005000"], // Albert / Deliford
  "26050": ["3040001000", "3020053000"], // Altair / Alistair
  "26051": ["3030119000", "3030033000"], // Ryan (SR) / Lucius
  "26052": ["3040021000", "3020058000"], // Lennah / La Coiffe
  "26053": ["3020038000", "3040066000"], // Ippatsu / Lilele
  "26054": ["3030066000", "3030020000"], // Hazen (SR) / Soriz
  "26055": ["3040071000", "3040107000"], // Andira / Mahira
  "26056": ["3040088000", "3020031000"], // Yngwie / Lowain
  "26057": ["3030094000", "3030133000"], // Galadar (SR) / Laguna
  "26058": ["3040025000", "3020050000"], // Siegfried / Lunalu
  "26059": ["3030171000", "3020029000"], // Lucius (Fire) / Suframare
  "26060": ["3040010000", "3040102000"], // Charlotta / Melissabelle
  "26061": ["3020010000", "3030011000"], // Will / Abby (Promo)
  "26062": ["3040052000", "3030053000"], // Ghandagoza / Baotorda
  "26063": ["3030181000", "3030111000"], // Tyre / Yaia
  "26064": ["3040050000", "3040060000"], // Percival / Heles
  "26065": ["3040072000", "3040074000"], // Metera (Fire) / Catherine
  "26066": ["3040088000", "3030175000"], // Yngwie / Herja (SR)
  "26067": ["3020015000", "3030190000"], // Tanya / Predator
  "26068": ["3030012000", "3040013000"], // Ange / Seruel
  "26069": ["3020040000", "3020062000"], // Joel / Cailana
  "26070": ["3040122000", "3040041000"], // Scathacha / Sara
  "26071": ["3020063000", "3040094000"], // Drusilla / Veight
  "26072": ["3040000000", "3040021000"], // Gawain / Lennah
  "26073": ["3030014000", "3030185000"], // Ulamnuran / Ludmila
  "26074": ["3030055000", "3040009000"], // Ladiva / Cagliostro
  "26075": ["3030191000", "3020048000"], // Sevastien / Bridgette
  "26076": ["3030094000", "3030188000"], // Galadar (SR) / Deliford (SR)
  "26077": ["3040107000", "3040147000"], // Mahira / Vajra
  "26078": ["3040085000", "3040022000"], // Nemone / Melleau
  "26079": ["3040070000", "3040109000"], // Beatrix / Razia
  "26080": ["3030025000", "3030075000"], // Elta / J.J.
  "26081": ["3030224000", "3040064000"], // Mirin / Yodarha (SSR)
  "26082": ["3040180000", "3020029000"], // Tsubasa / Suframare
  "26083": ["3040147000", "3040197000"], // Vajra / Kumbhira
  "26084": ["3030059000", "3030185000"], // Zaja / Ludmila
  "26085": ["3030245000", "3040128000"], // Yuisis (Yukata) / Siegfried (Yukata)
  "26086": ["3040180000", "3030256000"], // Tsubasa / Rosine (SR)
  "26087": ["3020071000", "3030270000"], // Spinnah / Philosophia (SR)
  "26088": ["3040197000", "3040252000"], // Kumbhira / Vikala
  "26089": ["3040222000", "3040235000"], // Kolulu / Colossus
  "26090": ["3040252000", "3040313000"], // Vikala / Catura
  "26091": ["3040338000", "3040234000"], // Sho / Tabina
  "26092": ["3040313000", "3040377000"], // Catura / Cidala
  "26093": ["3040079000", "3040277000"], // Hallessena / Illnott
  "26094": ["3040377000", "3040441000"], // Cidala / Makura
  "26095": ["3020046000", "3040255000"], // Viceroy / Noa (Grand)
  "26096": ["3040441000", "3040502000"], // Makura / Payila
  "26097": ["3040166000", "3040168000"], // Katzelia / Haaselia
  "26098": ["3040502000", "3040569000"], // Payila / Indala
  "26099": ["3040337000", "3040034000"], // Tikoh / Fif
  "26100": ["3040581000", "3040533000"], // Tsukuyomi / Sato
  "26101": ["3040569000", "3040633000"], // Indala / Sandira
};

// Ordered by completed episode count. A skill unlock still consumes one step.
export const CROSS_FATE_REWARDS: Readonly<Record<string, readonly ({ attack: number } | { hp: number } | "skill")[]>> = {
  "3030009000": [{ attack: 400 }], // Gayne
  "3030004000": [{ attack: 360 }], // Helnar
  "3030002000": [{ hp: 180 }], // Mishra
  "3020017000": [{ attack: 250 }], // Zehek
  "3030005000": [{ hp: 200 }, { attack: 250 }], // Katalina
  "3020006000": [{ hp: 150 }], // Farrah
  "3030001000": [{ attack: 300 }], // Therese (Event)
  "3040004000": [{ hp: 330 }], // De La Fille
  "3020018000": ["skill"], // Rosamia
  "3020013000": [{ attack: 250 }], // Walder
  "3030017000": [{ hp: 220 }], // Danua
  "3020008000": ["skill"], // Anna
  "3030024000": [{ attack: 360 }], // Keehar
  "3040002000": [{ attack: 600 }, { hp: 200 }], // Aletheia
  "3030016000": [{ hp: 200 }], // Jessica (Event)
  "3030003000": [{ attack: 480 }], // Alec
  "3030015000": [{ attack: 400 }], // Aliza (Event)
  "3020020000": [{ attack: 300 }], // Feather
  "3030006000": [{ hp: 200 }, { attack: 200 }], // Io
  "3020000000": ["skill"], // Ryan
  "3040006000": [{ hp: 270 }, { attack: 360 }], // Yuel
  "3020016000": [{ attack: 250 }], // Mary
  "3040019000": [{ hp: 250 }], // Arulumaya
  "3030021000": [{ hp: 240 }], // Sara (Event)
  "3030022000": [{ attack: 360 }], // Jin (Event)
  "3020026000": [{ attack: 400 }], // Leonora
  "3040010000": [{ hp: 270 }, { attack: 420 }], // Charlotta
  "3030053000": [{ hp: 300 }, { attack: 290 }, { hp: 190 }], // Baotorda
  "3020031000": [{ hp: 110 }, { attack: 170 }, { attack: 170 }], // Lowain
  "3030019000": [{ attack: 480 }], // Vira
  "3030026000": [{ attack: 260 }], // Selfira (Event)
  "3030043000": [{ hp: 180 }, { attack: 350 }], // Mimlemel
  "3030007000": [{ attack: 360 }], // Eugen
  "3030046000": [{ attack: 400 }], // Carren
  "3020019000": [{ attack: 270 }, { hp: 80 }], // Stan
  "3030012000": [{ hp: 250 }, { attack: 300 }], // Ange
  "3020029000": ["skill", { hp: 160 }, { attack: 130 }], // Suframare
  "3030023000": [{ attack: 440 }], // Elmott
  "3030034000": [{ hp: 280 }], // Teena
  "3040012000": [{ attack: 450 }], // Metera
  "3030018000": [{ hp: 230 }], // Sutera
  "3030045000": [{ attack: 460 }], // Mariah
  "3030036000": [{ hp: 230 }], // Arusha
  "3030076000": [{ attack: 460 }], // Sahli Lao
  "3030064000": [{ attack: 460 }], // Milleore
  "3030068000": [{ attack: 400 }], // Mary (SR)
  "3030067000": [{ hp: 160 }], // Syr (Event)
  "3040044000": [{ hp: 240 }], // Societte
  "3030074000": [{ hp: 200 }], // Ceylan (Event)
  "3030073000": [{ attack: 270 }], // Pengy (Event)
  "3040023000": [{ attack: 600 }], // Lancelot
  "3030047000": [{ hp: 240 }], // Vane (Event)
  "3020037000": ["skill"], // Vanzza
  "3030102000": [{ hp: 280 }, { attack: 240 }], // Jasmine (SR)
  "3040029000": [{ attack: 630 }, { hp: 210 }], // Vaseraga
  "3040028000": [{ attack: 600 }], // Zeta
  "3040027000": [{ attack: 530 }], // Anila
  "3040071000": [{ hp: 270 }, { attack: 360 }], // Andira
  "3020048000": [{ hp: 110 }, { attack: 180 }], // Bridgette
  "3040008000": [{ hp: 220 }], // Sarunan
  "3040048000": [{ attack: 500 }], // Sarunan (Dark)
  "3020027000": [{ attack: 250 }], // Garma
  "3020005000": [{ hp: 180 }, { attack: 140 }], // Deliford
  "3040049000": [{ attack: 600 }, { hp: 200 }], // Silva
  "3020032000": [{ hp: 130 }], // Camieux
  "3030038000": [{ hp: 200 }], // Juri (Event)
  "3040013000": [{ attack: 540 }, { hp: 180 }], // Seruel
  "3040003000": [{ attack: 600 }], // Nezahualpilli
  "3040005000": [{ hp: 240 }], // Lady Grey
  "3030059000": [{ hp: 320 }, { attack: 290 }], // Zaja
  "3030122000": [{ attack: 510 }], // Redluck
  "3040024000": [{ hp: 330 }], // Sophia
  "3020045000": [{ hp: 190 }], // Pavidus
  "3020034000": [{ attack: 320 }], // Barawa
  "3040074000": [{ attack: 500 }, { hp: 180 }], // Catherine
  "3030127000": [{ attack: 440 }], // Sen
  "3020044000": [{ attack: 300 }], // Dante
  "3040076000": [{ hp: 240 }], // Aoidos
  "3040057000": [{ attack: 550 }], // Vania
  "3020056000": [{ hp: 110 }], // Thelonim
  "3030013000": [{ hp: 270 }], // Lamretta
  "3020052000": [{ attack: 300 }], // Lamretta (R)
  "3020057000": [{ hp: 170 }], // Rosine
  "3020059000": [{ attack: 260 }], // Chloe
  "3040081000": [{ hp: 220 }], // Korwa
  "3030155000": [{ attack: 480 }], // Cucouroux
  "3040045000": [{ attack: 600 }], // Albert
  "3040001000": [{ hp: 300 }], // Altair
  "3020053000": [{ hp: 110 }], // Alistair
  "3030119000": [{ attack: 480 }], // Ryan (SR)
  "3030033000": [{ attack: 480 }], // Lucius
  "3040021000": [{ hp: 330 }, { attack: 320 }], // Lennah
  "3020058000": [{ hp: 110 }], // La Coiffe
  "3020038000": [{ hp: 120 }], // Ippatsu
  "3040066000": [{ hp: 210 }], // Lilele
  "3030066000": [{ hp: 280 }], // Hazen (SR)
  "3030020000": [{ attack: 480 }], // Soriz
  "3040107000": [{ hp: 220 }, { attack: 470 }], // Mahira
  "3040088000": [{ hp: 360 }, { attack: 360 }], // Yngwie
  "3030094000": [{ hp: 320 }, { attack: 290 }], // Galadar (SR)
  "3030133000": [{ attack: 470 }], // Laguna
  "3040025000": [{ attack: 550 }], // Siegfried
  "3020050000": [{ attack: 300 }], // Lunalu
  "3030171000": [{ attack: 480 }], // Lucius (Fire)
  "3040102000": [{ attack: 630 }], // Melissabelle
  "3020010000": [{ attack: 280 }], // Will
  "3030011000": [{ attack: 480 }], // Abby (Promo)
  "3040052000": [{ attack: 630 }], // Ghandagoza
  "3030181000": [{ attack: 440 }], // Tyre
  "3030111000": [{ hp: 210 }], // Yaia
  "3040050000": [{ attack: 600 }], // Percival
  "3040060000": [{ attack: 540 }], // Heles
  "3040072000": [{ attack: 540 }], // Metera (Fire)
  "3030175000": [{ attack: 400 }], // Herja (SR)
  "3020015000": [{ hp: 150 }], // Tanya
  "3030190000": [{ attack: 480 }], // Predator
  "3020040000": [{ hp: 150 }], // Joel
  "3020062000": [{ attack: 270 }], // Cailana
  "3040122000": [{ attack: 540 }], // Scathacha
  "3040041000": [{ hp: 360 }], // Sara
  "3020063000": [{ hp: 110 }], // Drusilla
  "3040094000": [{ attack: 550 }], // Veight
  "3040000000": [{ hp: 360 }], // Gawain
  "3030014000": [{ attack: 470 }], // Ulamnuran
  "3030185000": [{ attack: 510 }, { hp: 150 }], // Ludmila
  "3030055000": [{ attack: 510 }], // Ladiva
  "3040009000": [{ hp: 330 }], // Cagliostro
  "3030191000": [{ hp: 230 }], // Sevastien
  "3030188000": [{ hp: 300 }], // Deliford (SR)
  "3040147000": [{ attack: 540 }, { hp: 180 }], // Vajra
  "3040085000": [{ attack: 540 }], // Nemone
  "3040022000": [{ attack: 540 }], // Melleau
  "3040070000": [{ attack: 600 }], // Beatrix
  "3040109000": [{ hp: 380 }], // Razia
  "3030025000": [{ hp: 200 }], // Elta
  "3030075000": [{ hp: 200 }], // J.J.
  "3030224000": [{ attack: 480 }], // Mirin
  "3040064000": [{ attack: 630 }], // Yodarha (SSR)
  "3040180000": [{ attack: 600 }, { hp: 200 }], // Tsubasa
  "3040197000": [{ attack: 630 }, { hp: 210 }], // Kumbhira
  "3030245000": [{ hp: 250 }], // Yuisis (Yukata)
  "3040128000": [{ attack: 600 }], // Siegfried (Yukata)
  "3030256000": [{ hp: 280 }], // Rosine (SR)
  "3020071000": [{ attack: 300 }], // Spinnah
  "3030270000": [{ attack: 470 }], // Philosophia (SR)
  "3040252000": [{ attack: 500 }, { hp: 250 }], // Vikala
  "3040222000": [{ hp: 240 }], // Kolulu
  "3040235000": [{ attack: 360 }], // Colossus
  "3040313000": [{ attack: 630 }, { hp: 210 }], // Catura
  "3040338000": [{ attack: 600 }], // Sho
  "3040234000": [{ attack: 600 }], // Tabina
  "3040377000": [{ attack: 540 }, { hp: 180 }], // Cidala
  "3040079000": [{ attack: 600 }], // Hallessena
  "3040277000": [{ attack: 600 }], // Illnott
  "3040441000": [{ attack: 540 }, { hp: 180 }], // Makura
  "3020046000": [{ hp: 120 }], // Viceroy
  "3040255000": [{ hp: 240 }], // Noa (Grand)
  "3040502000": [{ attack: 660 }, { hp: 220 }], // Payila
  "3040166000": [{ hp: 330 }], // Katzelia
  "3040168000": [{ attack: 580 }], // Haaselia
  "3040569000": [{ attack: 550 }, { hp: 200 }], // Indala
  "3040337000": [{ hp: 300 }], // Tikoh
  "3040034000": [{ hp: 340 }], // Fif
  "3040581000": [{ hp: 330 }], // Tsukuyomi
  "3040533000": [{ hp: 240 }], // Sato
  "3040633000": [{ attack: 600 }], // Sandira
  "3030037000": [{ attack: 400 }], // Farrah (SR)
};
