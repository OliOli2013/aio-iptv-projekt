/* AIO Tuner Journey V1 — pure, allowlisted guidance. No network or device actions. */
export const PROFILE_KEY='aio_tuner_profile_v1';
export const JOURNEY_KEY='aio:tuner-journey:v1';
export const SYSTEMS=Object.freeze({
 openatv:{name:'OpenATV',manager:'ipk'},openpli:{name:'OpenPLi',manager:'ipk'},
 egami:{name:'EGAMI',manager:'ipk'},openvix:{name:'OpenViX',manager:'ipk'},
 openbh:{name:'OpenBH',manager:'ipk'},vti:{name:'VTi',manager:'ipk'},
 pure2:{name:'PurE2',manager:'ipk'},dreamos:{name:'DreamOS',manager:'deb'}
});
const clean=(s)=>typeof s==='string'?s.trim().slice(0,100):'';
export function systemId(value){
 const key=clean(value).toLowerCase().replace(/\s+/g,'');
 return Object.hasOwn(SYSTEMS,key)?key:'';
}
export function normalizeProfile(raw){
 const p=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw:{};
 return {model:clean(p.model),system:clean(p.system),systemVersion:clean(p.systemVersion),python:clean(p.python)};
}
export function scopeFor(raw){
 const p=normalizeProfile(raw);
 return JSON.stringify([p.model,p.system,p.systemVersion].map(v=>v.toLowerCase()));
}
export function profileLabel(raw){
 const p=normalizeProfile(raw);
 return [p.model,p.system,p.systemVersion].filter(Boolean).join(' · ')||'Plan ogólny — bez zapisanego profilu';
}
const generic={
 'przed-startem':'guide-enigma2-pierwsze-kroki.html#model-i-system',
 image:'guide-instalacja-image.html',
 siec:'guide-enigma2-pierwsze-kroki.html#siec-i-openwebif',
 pakiety:'guide-instalacja-pakietow-enigma2.html',
 'kanaly-epg':'guide-kopie-i-serwis-enigma2.html#epg-picony',
 backup:'guide-kopie-i-serwis-enigma2.html#kopia-ustawien',
 diagnoza:'guide-diagnostyka-enigma2.html'
};
export function guideLink(raw,chapter){
 if(!Object.hasOwn(generic,chapter))return 'guides.html';
 const id=systemId(normalizeProfile(raw).system);
 return id?'guide-system-'+id+'.html#'+chapter:generic[chapter];
}
const task=(id,title,href,label)=>({id,title,href,label});
export function stagesFor(raw){
 const p=normalizeProfile(raw),guide=c=>guideLink(p,c);
 return [
  {id:'choose',title:'Wybór odbiornika i systemu',desc:'Ustal wymagania i dokładny model. Jeśli tuner już działa, wystarczy zweryfikować jego konfigurację.',tasks:[
   task('model','Znam dokładny model i rewizję odbiornika.','my-tuner.html','Zapisz profil'),
   task('requirements','Sprawdziłem obsługę głowic, obrazu, pamięci i interesujących mnie funkcji.','smart-tuner.html','Smart Tuner'),
   task('image-choice','Znam nazwę i wersję image lub wybrałem obraz zgodny z modelem.',guide('przed-startem'),'Sprawdź system')]},
  {id:'prepare',title:'Przygotowanie i instalacja image',desc:'Flashowanie nie jest obowiązkowe. Zachowaj działający system, jeśli nie potrzebujesz zmiany.',tasks:[
   task('prebackup','Mam kopię potrzebnych ustawień lub potwierdziłem, że nowy tuner nie zawiera danych.',guide('backup'),'Kopia zapasowa'),
   task('method','Znam właściwą metodę instalacji i docelowy slot albo zdecydowałem się zachować obecny image.',guide('image'),'Instrukcja image'),
   task('boot','Odbiornik uruchamia się i mogę wejść do menu.', 'systems.html','Systemy')]},
  {id:'setup',title:'Pierwsza konfiguracja i bezpieczeństwo',desc:'Język, obraz, sieć, dostęp lokalny oraz instalacja antenowa.',tasks:[
   task('av','Ustawiłem język, zegar i tryb obrazu.',guide('siec'),'Konfiguracja'),
   task('network','Sprawdziłem sieć, adres IP i zabezpieczenie dostępu administracyjnego.',guide('siec'),'Sieć i OpenWebif'),
   task('reception','Skonfigurowałem głowice lub źródło odbioru i sprawdziłem obraz oraz dźwięk.',guide('siec'),'Ustawienia tunera')]},
  {id:'backup',title:'Punkt powrotu do działającej konfiguracji',desc:'Kopia przed kolejnymi zmianami i sprawdzenie, czy można ją odzyskać.',tasks:[
   task('save-settings','Zapisałem kopię ustawień i bukietów poza pamięcią wewnętrzną.',guide('backup'),'Kopie'),
   task('restore-plan','Wiem, gdzie jest kopia i jak wrócić do działającego obrazu.',guide('backup'),'Przywracanie')]},
  {id:'channels',title:'Kanały, EPG i picony',desc:'Dopasuj listę do rzeczywistej instalacji i źródeł telewizji.',tasks:[
   task('bouquets','Sprawdziłem listę i bukiety lub świadomie pozostawiłem obecny układ.','start-here.html#lista-kanalow','Kreator list'),
   task('epg','Sprawdziłem program TV, zegar i źródło EPG.',guide('kanaly-epg'),'EPG'),
   task('picons','Sprawdziłem ikony kanałów lub zdecydowałem, że ich nie potrzebuję.',guide('kanaly-epg'),'Picony')]},
  {id:'plugins',title:'Wtyczki, skórki i rozszerzenia',desc:'Dobieraj format, architekturę, wersję Pythona i wymagania konkretnego projektu.',tasks:[
   task('compat','Sprawdziłem zgodność dodatków z moim image.','compatibility.html','Centrum zgodności'),
   task('install','Zainstalowałem potrzebne dodatki lub zdecydowałem, że nie są potrzebne.',guide('pakiety'),'Instalacja pakietów'),
   task('plugin-test','Sprawdziłem działanie odbiornika po zmianach.','projects-aio.html','Projekty AIO')]},
  {id:'daily',title:'Codzienne korzystanie z odbiornika',desc:'Pilot, nagrywanie, timeshift i aplikacje dodatkowe — według własnych potrzeb.',tasks:[
   task('remote','Znam podstawowe funkcje pilota i menu.','guide-enigma2-pilot-funkcje.html','Pilot'),
   task('storage','Sprawdziłem miejsce i działanie nagrywania/timeshiftu albo nie korzystam z nich.','guide-kopie-i-serwis-enigma2.html#nagrania-timeshift','Dysk i nagrania'),
   task('companion','Sprawdziłem potrzebne aplikacje zdalne albo nie korzystam z nich.','android-apps.html','Aplikacje')]},
  {id:'maintain',title:'Aktualizacje, serwis i diagnostyka',desc:'Utrzymanie nie kończy się po instalacji. Kontroluj aktualizacje i diagnozuj problemy przed naprawą.',tasks:[
   task('updates','Wiem, gdzie sprawdzić wersje i zmiany przed aktualizacją.','my-tuner.html#moje-aktualizacje','Moje aktualizacje'),
   task('diagnose','Wiem, jak odczytać komunikaty i zebrać zanonimizowany log.',guide('diagnoza'),'Diagnostyka'),
   task('support','Wiem, jak przygotować zgłoszenie z modelem, image i objawami.','report-error.html','Zgłoszenie')]}
 ];
}
const validIds=new Set(stagesFor({}).flatMap(s=>s.tasks.map(t=>t.id)));
export function sanitizeDone(raw){
 return Array.isArray(raw)?[...new Set(raw.filter(x=>typeof x==='string'&&validIds.has(x)))]:[];
}
export function normalizeStore(raw){
 if(!raw||typeof raw!=='object'||!Array.isArray(raw.plans))return {plans:[]};
 const plans=[],seen=new Set();
 for(const x of raw.plans.slice(-12)){
  if(!x||typeof x.scope!=='string'||x.scope.length>800||seen.has(x.scope))continue;
  seen.add(x.scope);plans.push({scope:x.scope,done:sanitizeDone(x.done)});
 }
 return {plans};
}
export function doneFor(raw,profile){
 const scope=scopeFor(profile);
 return normalizeStore(raw).plans.find(x=>x.scope===scope)?.done||[];
}
export function setDone(raw,profile,done){
 const scope=scopeFor(profile),plans=normalizeStore(raw).plans.filter(x=>x.scope!==scope);
 const clean=sanitizeDone(done);
 if(clean.length)plans.push({scope,done:clean});
 return {plans:plans.slice(-12)};
}
export function progressFor(profile,done){
 const set=new Set(sanitizeDone(done)),stages=stagesFor(profile);
 const tasks=stages.flatMap(stage=>stage.tasks);
 const completed=tasks.filter(t=>set.has(t.id)).length;
 const nextStage=stages.find(stage=>stage.tasks.some(t=>!set.has(t.id)))||null;
 return {completed,total:tasks.length,percent:Math.round(completed/tasks.length*100),stageCount:stages.filter(s=>s.tasks.every(t=>set.has(t.id))).length,nextStage,next:nextStage?.tasks.find(t=>!set.has(t.id))||null};
}
/* Only a plain basename with one known extension is accepted. No arbitrary shell input. */
export function packageCommand(profile,filename,managerConfirmed){
 const system=systemId(normalizeProfile(profile).system),manager=SYSTEMS[system]?.manager;
 if(!manager||managerConfirmed!==manager)return {ok:false,reason:'Najpierw potwierdź system i menedżer pakietów na tunerze.'};
 const name=typeof filename==='string'?filename.trim():'';
 if(name.length>160||!new RegExp('^[A-Za-z0-9][A-Za-z0-9._+~-]*\\.'+manager+'$').test(name)||name.includes('..'))return {ok:false,reason:'Podaj samą nazwę pliku z rozszerzeniem .'+manager+' (bez ścieżki, spacji ani znaków specjalnych).'};
 return {ok:true,manager,command:manager==='ipk'?'opkg install /tmp/'+name:'dpkg -i /tmp/'+name};
}

/* One diagnostic branch per symptom. Results are suggestions, never automatic repairs. */
const diagnostic={
 package:{question:'Czy komunikat instalatora wskazuje brak miejsca, niezgodną architekturę lub brak zależności?',
  yes:['Nie wymuszaj instalacji. Zapisz komunikat; sprawdź df -h /, format pakietu i zgodność Pythona.','guide-instalacja-pakietow-enigma2.html#bledy-pakietow','Błędy pakietów'],
  no:['Sprawdź, czy plik jest kompletny i znajduje się w /tmp. Użyj menedżera właściwego dla image.','start-here.html#generator-pakietu','Generator polecenia']},
 channels:{question:'Czy działa przynajmniej jeden niekodowany kanał z tej samej instalacji?',
  yes:['Odbiór jest możliwy na sprawdzonym kanale; porównaj bukiety i ServiceRef. Przywracaj listę dopiero po wykonaniu kopii.','guide-kopie-i-serwis-enigma2.html#bukiety','Kopia i import bukietów'],
  no:['Sprawdź źródło sygnału, ustawienia głowicy, satelitę i DiSEqC. Sama reinstalacja listy może nie pomóc.','guide-enigma2-pierwsze-kroki.html','Podstawowa konfiguracja']},
 epg:{question:'Czy tuner pokazuje aktualny program na innych kanałach?',
  yes:['Sprawdź mapowanie brakujących kanałów i źródło EPG. Picony mają osobne ustawienia.','guide-kopie-i-serwis-enigma2.html#epg-picony','Mapowanie EPG i piconów'],
  no:['Sprawdź zegar, źródło programu, miejsce zapisu i ostatni wynik importu. Nie instaluj kilku importerów bez rozpoznania przyczyny.','guide-kopie-i-serwis-enigma2.html#epg-picony','Źródła i ustawienia EPG']},
 network:{question:'Czy odbiornik ma adres IP i jest w tej samej zaufanej sieci co komputer lub telefon?',
  yes:['Sprawdź dostęp do OpenWebif w sieci lokalnej i czy usługa jest włączona. Nie przekierowuj portów do internetu.','guide-enigma2-pierwsze-kroki.html#siec-i-openwebif','OpenWebif i sieć'],
  no:['Sprawdź przewód LAN lub Wi-Fi, DHCP i adres w menu odbiornika. Dopiero potem testuj dostęp do usług.','guide-enigma2-pierwsze-kroki.html#siec-i-openwebif','Konfiguracja sieci']},
 recording:{question:'Czy dysk jest widoczny i ma wolne miejsce?',
  yes:['Sprawdź ścieżkę nagrań, uprawnienia i wykonaj krótką próbę. Nie formatuj działającego dysku w ramach diagnozy.','guide-kopie-i-serwis-enigma2.html#nagrania-timeshift','Nagrania i timeshift'],
  no:['Sprawdź podłączenie i montowanie nośnika; zachowaj dane przed jakimikolwiek zmianami partycji.','guide-kopie-i-serwis-enigma2.html#nagrania-timeshift','Sprawdzenie dysku']},
 crash:{question:'Czy po restarcie można wejść do menu i odczytać najnowszy crashlog?',
  yes:['Zachowaj log, zapisz ostatnią zmianę i przeanalizuj błąd przed usuwaniem wtyczek. Zanonimizuj prywatne dane.','log-analyzer.html','Analizator logów'],
  no:['Nie wykonuj serii wymuszonych restartów. Sprawdź instrukcję recovery dokładnego modelu i dostęp do działającego slotu lub kopii.','guide-instalacja-image.html','Recovery i image']},
 other:{question:'Czy potrafisz powtórzyć problem i podać dokładny komunikat?',
  yes:['Zapisz czynności odtworzenia, model, image i komunikat.','report-error.html','Przygotuj zgłoszenie'],
  no:['Zapisz okoliczności i częstotliwość problemu, nie zmieniaj wielu ustawień naraz.','errors.html','Baza błędów']}
};
export function diagnosticQuestion(symptom){
 return Object.hasOwn(diagnostic,symptom)?diagnostic[symptom].question:'';
}
export function diagnosticAdvice(symptom,answer){
 if(!Object.hasOwn(diagnostic,symptom)||!['yes','no','unknown'].includes(answer))return null;
 const [text,href,label]=answer==='unknown'?['Nie zgaduj wyniku. Najpierw zbierz informacje o modelu, image i objawie; nie wykonuj automatycznych napraw.','guide-diagnostyka-enigma2.html','Zbierz dane diagnostyczne']:diagnostic[symptom][answer];
 return {text,href,label};
}
