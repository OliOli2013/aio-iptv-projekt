/* Specific differences are tied to the named edition. See individual guides for details. */
export const images={
  openatv:{name:'OpenATV',focus:'Często zmieniasz obraz lub testujesz dodatki. Menedżer pozwala wybrać wydanie z sieci albo lokalną paczkę.',
    tool:'Flash online/lokalnie, MultiBoot na obsługiwanych tunerach, ustawienia przywracania po instalacji.',
    check:'Sprawdź, czy pobierasz obraz na jeden slot, czy pełne recovery. Wersje testowe mogą zmienić zgodność wtyczek.',
    source:'https://openatv.github.io/enigma2-doku/en/wartung/flash-online/'},
  openpli:{name:'OpenPLi',focus:'Chcesz samodzielnie dobrać dodatki i zdecydować, czy pozostać przy stabilnej gałęzi.',
    tool:'Strona pobierania rozdziela wydania stabilne i rozwojowe. Dostępne gałęzie zależą od modelu.',
    check:'Zobacz, czy dla Twojego odbiornika istnieje jeszcze wydanie stabilne. Przed zmianą głównej wersji sprawdź dodatki i skórkę.',
    source:'https://openpli.org/download'},
  openvix:{name:'OpenViX',focus:'Regularnie robisz kopie i chcesz osobno zabezpieczyć konfigurację oraz kompletny system.',
    tool:'Backup Manager zapisuje ustawienia, a Image Manager obsługuje całe obrazy. Zespół udostępnia instrukcje USB dla konkretnych tunerów.',
    check:'Część instrukcji opisuje starsze wydania. Porównaj strukturę rozpakowanego folderu z instrukcją dla swojego odbiornika.',
    source:'https://www.openvix.co.uk/index.php/guides-and-tutorials/receiver-usb-flashing-guides/'},
  egami:{name:'EGAMI',focus:'Chcesz zarządzać dodatkami i wyglądem z poziomu panelu EGAMI.',
    tool:'Panel EGAMI grupuje narzędzia i dodatki. Wydawca porządkuje obrazy według serii urządzeń i gałęzi systemu.',
    check:'Sprawdź wersję Pythona w wybranym wydaniu. Przykładowo EGAMI 11.0 opisano jako OE-A 5.6 z Pythonem 3.13.',
    source:'https://www.egami-image.com/index.php?app=downloads'},
  openbh:{name:'OpenBH',focus:'Korzystasz z narzędzi OpenBH i chcesz zachować ustawienia przy wymianie systemu.',
    tool:'Backup & Image Manager pomaga przygotować kopię i wybrać nowy obraz.',
    check:'Przejście z 5.6 na 6.0 wymaga ponownego wgrania image. Dla 6.0 sprawdź działanie dodatków z Pythonem 3.14.',
    source:'https://board.openbh.net/threads/openbh-6-0-release-now-available.10033/'},
  vti:{name:'VTi',focus:'Masz obsługiwany model Vu+ i chcesz korzystać z narzędzi VTi Panel.',
    tool:'Panel VTi, kopie ustawień i instalacja USB z katalogiem vuplus. Potwierdzenie zależy od modelu.',
    check:'Porównaj pełny symbol, np. Duo 4K i Duo 4K SE mają osobne katalogi. Sprawdź również wersję Pythona wymaganą przez wtyczki.',
    source:'https://wiki.vuplus-support.org/index.php?title=VTi_Installation'},
  pure2:{name:'PurE2',focus:'Chcesz dostosować zachowanie pilota, klawiatury i interfejsu do własnych przyzwyczajeń.',
    tool:'pManager skupia opcje systemu oraz ustawienia sterowania. Nazwy części funkcji różnią się od OpenATV.',
    check:'Sprawdź dostępność repozytorium pakietów dla danej wersji. Przed flashowaniem sprawdź sposób uruchomienia boot menu.',
    source:'https://www.linuxsat-support.com/cms/article/33-pure2-general-setup/'},
  dreamos:{name:'DreamOS',focus:'Masz obsługiwaną generację Dreambox i chcesz pracować w środowisku producenta.',
    tool:'Rescue Loader na obsługiwanych urządzeniach pozwala wgrać system z przeglądarki przez sieć lokalną.',
    check:'Sprawdź generację Dreambox i format obrazu. Dodatki wybieraj w wersji DEB dla konkretnego DreamOS i procesora.',
    source:'https://wiki.blue-panel.com/index.php/Rescue_Loader'},
  teamblue:{name:'teamBlue',focus:'Masz GigaBlue i szukasz dystrybucji skupionej na tej marce.',
    tool:'Projekt społeczności oparty na OpenPLi. Katalog wydań jest uporządkowany według modeli GigaBlue.',
    check:'Sprawdź m.in. dopisek Pro. Quad 4K i Quad 4K Pro mają osobne pozycje w katalogu.',
    source:'https://images.teamblue.tech/',manager:'Sprawdź feed i architekturę dla konkretnego wydania.'},
  hdsatelit:{name:'HD Satelit',focus:'Chcesz przetestować image rozwijany osobno dla kolejnych rodzin odbiorników.',
    tool:'Karta sprzętu pokazuje etap wsparcia i, przy udostępnionych obrazach, instrukcje oraz sumy kontrolne.',
    check:'Wpis „Under study” oznacza analizę sprzętu. Sprawdź, czy udostępniono plik, oraz czy ma status alpha lub beta.',
    source:'https://stb.hdsatelit.com/en/receptoare/',manager:'Sprawdź instrukcję dla modelu i wydania HD Satelit.'}
};
export function mountCompare(branding){
  const first=document.getElementById('ig-left'),second=document.getElementById('ig-right');
  const grid=document.getElementById('ig-comparison');
  const node=(tag,value)=>{const n=document.createElement(tag);if(value)n.textContent=value;return n;};
  for(const [id,entry] of Object.entries(images)){
    for(const select of [first,second])select.add(new Option(entry.name,id));
  }
  const qs=new URLSearchParams(location.search);
  first.value=Object.hasOwn(images,qs.get('a'))?qs.get('a'):'openatv';
  second.value=Object.hasOwn(images,qs.get('b'))?qs.get('b'):'openpli';
  function draw(){
    if(first.value===second.value)second.value=first.value==='openpli'?'openatv':'openpli';
    for(const [a,b] of [[first,second],[second,first]]){
      for(const opt of a.options)opt.disabled=opt.value===b.value;
    }
    const ids=[first.value,second.value];
    grid.replaceChildren();
    for(const id of ids){
      const cell=node('div'),b=branding[id];
      cell.className='ig-image-title';
      if(b?.thumbnail){
        const img=node('img');img.alt='';img.src=b.thumbnail;img.width=114;img.height=64;cell.append(img);
      }else cell.append(node('b',images[id].name));
      cell.append(node('h3',images[id].name));grid.append(cell);
    }
    for(const [key,title] of [['focus','Kiedy warto wybrać'],['tool','Co znajdziesz w systemie'],['manager','Dodatki i pakiety'],['check','Co sprawdzić przed zmianą']]){
      grid.append(node('h4',title));
      for(const id of ids){
        const cell=node('p',key==='manager'?(branding[id]?.package_manager||images[id][key]||'Sprawdź u wydawcy'):images[id][key]);
        cell.setAttribute('aria-label',images[id].name+' · '+title);grid.append(cell);
      }
    }
    for(const id of ids){
      const links=node('div');
      if(!images[id].manager){
        const guide=node('a','Poradnik AIO');guide.href='guide-system-'+id+'.html';links.append(guide);
      }
      const source=node('a','Źródło ↗');source.href=images[id].source;source.target='_blank';source.rel='noopener noreferrer';
      links.append(source);grid.append(links);
    }
    if(new URLSearchParams(location.search).get('widok')==='porownanie'){
      const u=new URL(location.href);u.searchParams.set('a',first.value);u.searchParams.set('b',second.value);
      history.replaceState(history.state,'',u);
    }
  }
  first.onchange=second.onchange=draw;
  document.getElementById('ig-swap').onclick=()=>{
    const old=first.value;first.value=second.value;second.value=old;draw();
  };
  draw();
  return draw;
}
