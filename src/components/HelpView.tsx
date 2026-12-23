import { useState } from 'react';
import {
  BookOpen,
  Calculator,
  FileDown,
  FolderOpen,
  Mail,
  PenTool,
  ScanBarcode,
  Scissors,
  ShoppingCart,
  SlidersHorizontal,
  Smartphone,
  X,
  ZoomIn,
} from 'lucide-react';
import { PillowcaseIcon } from './ServiceIcons';

type HelpFilterId = 'all' | 'quotes' | 'cart' | 'store' | 'pwa';

const HELP_FILTERS: { id: HelpFilterId; label: string }[] = [
  { id: 'all', label: 'Wszystko' },
  { id: 'quotes', label: 'Wyceny i skracanie' },
  { id: 'cart', label: 'Koszyk i PDF' },
  { id: 'store', label: 'Panel sklepu i wzory' },
  { id: 'pwa', label: 'Instalacja PWA' },
];

interface ScreenshotCardProps {
  src: string;
  alt: string;
  caption: string;
  onZoom: (img: { src: string; alt: string; caption: string }) => void;
  compact?: boolean;
}

function ScreenshotCard({ src, alt, caption, onZoom, compact = false }: ScreenshotCardProps) {
  return (
    <figure className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50 flex flex-col">
      <button
        type="button"
        onClick={() => onZoom({ src, alt, caption })}
        className="group relative block w-full bg-white text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
        title="Kliknij, aby powiększyć zrzut ekranu"
      >
        <img
          src={src}
          alt={alt}
          loading="lazy"
          className={`w-full ${
            compact ? 'h-52 object-contain p-2 bg-slate-50' : 'h-auto object-cover'
          } transition-transform duration-200 group-hover:scale-[1.01]`}
        />
        <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-900/80 text-white text-[11px] font-medium opacity-90 group-hover:opacity-100 transition-opacity">
          <ZoomIn className="w-3 h-3" />
          <span>Powiększ</span>
        </span>
      </button>
      <figcaption className="px-3.5 py-2.5 text-xs text-slate-600 border-t border-slate-200 bg-white">
        {caption}
      </figcaption>
    </figure>
  );
}

export function HelpView() {
  const [activeFilter, setActiveFilter] = useState<HelpFilterId>('all');
  const [zoomedImage, setZoomedImage] = useState<{
    src: string;
    alt: string;
    caption: string;
  } | null>(null);

  const show = (group: Exclude<HelpFilterId, 'all'>) =>
    activeFilter === 'all' || activeFilter === group;

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Header & Interactive Section Filter */}
      <div className="space-y-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Instrukcja obsługi Szycie+
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Aktualny przewodnik ze zrzutami ekranu z nowej wersji aplikacji. Kliknij dowolny zrzut, aby go powiększyć.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Sekcje instrukcji"
          className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit"
        >
          {HELP_FILTERS.map((tab) => {
            const isActive = activeFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 1. Start, wybór sklepu i menu usług */}
      {show('quotes') && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2.5 text-slate-900">
            <BookOpen className="w-5 h-5 text-emerald-700 shrink-0" />
            <h2 className="text-base font-bold">1. Wybór sklepu i menu usług</h2>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">
            Po uruchomieniu aplikacji wybierz swój sklep — wybór zostanie zapamiętany na urządzeniu, a w każdej chwili możesz go zmienić przyciskiem <strong className="text-slate-800">Zmień sklep</strong> w górnym pasku. Na ekranie startowym wybierasz jeden z czterech modułów:
          </p>
          <ul className="list-disc list-inside text-sm text-slate-600 space-y-1">
            <li>
              <strong className="text-slate-800">Szycie na wymiar</strong> — pełna wycena zasłon i firan z tkanin metrażowych wraz z dodatkami i rysunkiem technicznym.
            </li>
            <li>
              <strong className="text-slate-800">Skracanie gotowca</strong> — szybka wycena skracania od dołu lub od góry z wbudowaną bazą ponad 500 gotowców.
            </li>
            <li>
              <strong className="text-slate-800">Poszewka na suwak</strong> — wycena szycia poszewki z dowolnej tkaniny sklepu dla wybranego lub własnego rozmiaru.
            </li>
            <li>
              <strong className="text-slate-800">Usługa niestandardowa</strong> — dowolny kosztorys z katalogu, cennika usług lub ręczny wraz ze szkicownikiem dla krawcowej.
            </li>
          </ul>
          <ScreenshotCard
            src="./help/screen-hub.png"
            alt="Ekran startowy Szycie+ z wyborem usługi"
            caption="Ekran startowy aplikacji Szycie+: wybór sklepu w górnym pasku oraz 4 moduły usług krawieckich."
            onZoom={setZoomedImage}
          />
        </section>
      )}

      {/* 2. Szycie zasłon i firan + skaner EAN */}
      {show('quotes') && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2.5 text-slate-900">
            <Calculator className="w-5 h-5 text-emerald-700 shrink-0" />
            <h2 className="text-base font-bold">2. Kalkulator szycia na wymiar, skaner EAN i korekta kosztorysu</h2>
          </div>
          <ol className="list-decimal list-inside text-sm text-slate-600 space-y-1.5 leading-relaxed">
            <li>
              Wybierz <strong className="text-slate-800">Zasłony</strong> lub{' '}
              <strong className="text-slate-800">Firany</strong> oraz styl zawieszenia (Kółka, Żabki, Szelki, Taśma, Tunel).
            </li>
            <li>
              Wyszukaj tkaninę po referencji, nazwie lub kliknij ikonę{' '}
              <span className="inline-flex items-center gap-1 font-semibold text-slate-800">
                <ScanBarcode className="w-3.5 h-3.5 text-emerald-700" />
                skanera EAN
              </span>
              , aby zeskanować kod kreskowy aparatem telefonu.
            </li>
            <li>
              Wpisz <strong className="text-slate-800">szerokość na płasko</strong>, wysokość oraz liczbę sztuk — dotyczy to wszystkich <strong className="text-slate-800">10 wariantów szycia</strong> (wszystkich 5 stylów Zasłon i wszystkich 5 stylów Firan). Przy Firanach wpis <strong className="text-slate-800">0 cm</strong> w polu obszycia dolnego oznacza fabryczną ołowiankę. Pod wyszukiwarką znajdziesz też pasek <strong className="text-slate-800">Ostatnie</strong> (4 ostatnio używane tkaniny) oraz <strong className="text-slate-800">szybkie wymiary</strong>.
            </li>
            <li>
              Przy <strong className="text-slate-800">Kółkach</strong> kalkulator automatycznie pilnuje parzystej liczby kółek i pełnych paczek. Jeśli wymiar przekracza szerokość lub wysokość belki tkaniny, pojawi się wyraźne ostrzeżenie. Wydruk A4/PDF dla szycia generuje <strong className="text-slate-800">2 strony</strong>: <em>Dla krawcowej</em> (na płasko) oraz <em>Dla klienta</em> (po zmarszczeniu).
            </li>
            <li>
              Kliknij <strong className="text-slate-800">Oblicz wycenę</strong> — możesz kliknąć dowolną podkreśloną cenę lub ilość w kosztorysie, aby ją ręcznie skorygować (zmieniony wiersz podświetli się na żółto).
            </li>
          </ol>
          <ScreenshotCard
            src="./help/screen-szycie.png"
            alt="Kalkulator szycia na wymiar z tabelą kosztorysu i wizualizacją SVG"
            caption="Kalkulator Szycie na wymiar: formularz parametrów, kontrola szerokości belki, interaktywny kosztorys i rysunek techniczny."
            onZoom={setZoomedImage}
          />
        </section>
      )}

      {/* 3. Skracanie gotowców */}
      {show('quotes') && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2.5 text-slate-900">
            <Scissors className="w-5 h-5 text-emerald-700 shrink-0" />
            <h2 className="text-base font-bold">3. Skracanie gotowców (od dołu i od góry)</h2>
          </div>
          <ul className="list-disc list-inside text-sm text-slate-600 space-y-1.5 leading-relaxed">
            <li>
              <strong className="text-slate-800">Od dołu</strong> — nalicza gotowiec (jeśli wybrany z katalogu), usługę z cennika sklepu dobraną automatycznie do szerokości (<span className="font-mono text-xs text-slate-800">Skracanie do 150 cm</span>, <span className="font-mono text-xs text-slate-800">do 200 cm</span> lub <span className="font-mono text-xs text-slate-800">do 300 cm</span>) oraz ewentualne nici.
            </li>
            <li>
              <strong className="text-slate-800">Od góry</strong> — pozwala dobrać nowe zawieszenie (np. kółka lub taśmę marszczącą) i wylicza potrzebne dodatki oraz robociznę.
            </li>
            <li>
              Po wybraniu gotowca z katalogu szerokość i wysokość pierwotna uzupełniają się automatycznie, a rysunek techniczny pokazuje dokładnie, ile centymetrów i z której strony krawcowa ma odciąć.
            </li>
          </ul>
          <ScreenshotCard
            src="./help/screen-skracanie.png"
            alt="Moduł Skracanie gotowca z kosztorysem i linią cięcia"
            caption="Skracanie gotowca: automatyczny próg cennika (Skracanie do 150 cm) i wyraźna linia cięcia na rysunku technicznym."
            onZoom={setZoomedImage}
          />
        </section>
      )}

      {/* 4. Poszewka na suwak */}
      {show('quotes') && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2.5 text-slate-900">
            <PillowcaseIcon className="w-5 h-5 text-emerald-700 shrink-0" />
            <h2 className="text-base font-bold">4. Poszewka na suwak</h2>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">
            Wybierz tkaninę z katalogu sklepu (lub zeskanuj jej kod EAN), kliknij jeden z popularnych rozmiarów (<strong className="text-slate-800">40×40</strong>, <strong className="text-slate-800">45×45</strong>, <strong className="text-slate-800">50×50</strong>, <strong className="text-slate-800">40×60</strong>, <strong className="text-slate-800">50×70</strong>, <strong className="text-slate-800">70×80 cm</strong>) albo wpisz własne wymiary i wskaż krawędź suwaka. Kalkulator automatycznie obliczy potrzebny metraż tkaniny z zapasem na szwy, doliczy usługę z cennika sklepu (<span className="font-mono text-xs text-slate-800">Ref. 49321335</span>) oraz wygeneruje schemat techniczny do koszyka, zapisu lub PDF.
          </p>
          <ScreenshotCard
            src="./help/screen-poszewka.png"
            alt="Kalkulator Poszewka na suwak z kosztorysem i schematem technicznym"
            caption="Poszewka na suwak: dobór tkaniny, szybkie rozmiary, stawka usługi z cennika sklepu i schemat techniczny rozkroju."
            onZoom={setZoomedImage}
          />
        </section>
      )}

      {/* 5. Usługa niestandardowa */}
      {show('quotes') && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2.5 text-slate-900">
            <PenTool className="w-5 h-5 text-emerald-700 shrink-0" />
            <h2 className="text-base font-bold">5. Usługa niestandardowa i szkicownik techniczny</h2>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">
            Dla nietypowych zleceń (np. obrusy, bieżniki, rolety, przeróbki) możesz połączyć dowolne produkty z katalogu sklepu, pozycje z cennika usług oraz własne stawki wpisane ręcznie. Po prawej stronie znajduje się szkicownik z siatką (lub możliwością wgrania zdjęcia), który drukuje się bezpośrednio na karcie A4 / PDF.
          </p>
          <ScreenshotCard
            src="./help/screen-niestandardowa.png"
            alt="Usługa niestandardowa z kosztorysem i szkicownikiem technicznym"
            caption="Usługa niestandardowa: dodawanie produktów z katalogu, usług z cennika oraz własnego szkicu na siatce."
            onZoom={setZoomedImage}
          />
        </section>
      )}

      {/* 6. Koszyk klienta, zapisane projekty i PDF / A4 */}
      {show('cart') && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2.5 text-slate-900">
            <ShoppingCart className="w-5 h-5 text-emerald-700 shrink-0" />
            <h2 className="text-base font-bold">6. Koszyk klienta (wiele projektów), zapisane zlecenia i PDF / A4</h2>
          </div>
          <div className="space-y-2 text-sm text-slate-600 leading-relaxed">
            <p>
              <strong className="text-slate-800">Pojedynczy projekt:</strong> działa bez koszyka — kliknij bezpośrednio{' '}
              <span className="inline-flex items-center gap-1 font-semibold text-slate-800">
                <FileDown className="w-3.5 h-3.5 text-emerald-700" />
                PDF
              </span>{' '}
              lub <strong className="text-slate-800">A4</strong>, aby wydrukować czarno-białą kartę z kosztorysem i rysunkiem (działa także bez logowania). Po zalogowaniu na konto sklepu lub administratora możesz dodatkowo kliknąć <strong className="text-slate-800">Zapisz</strong> (podaj 6-cyfrowy numer zlecenia).
            </p>
            <p>
              <strong className="text-slate-800">Wiele projektów dla jednego klienta (Koszyk):</strong> kliknij <strong className="text-slate-800">Do koszyka</strong> przy pierwszym projekcie — w górnym pasku pojawi się zielona ikona koszyka z licznikiem. Wybierz z menu kolejną usługę i dodaj następny projekt. W koszyku nazwiesz pomieszczenia (np. Salon, Sypialnia), wyedytujesz lub zduplikujesz pozycje, po zalogowaniu zapiszesz całość pod jednym numerem zlecenia oraz pobierzesz <strong className="text-slate-800">Zbiorczy PDF</strong> lub uruchomisz <strong className="text-slate-800">Drukuj A4</strong> w jednym spójnym stylu (najpierw osobna karta techniczna i rysunek każdego projektu, a na ostatniej stronie łączne podsumowanie kosztów i podpisy).
            </p>
            <p>
              <strong className="text-slate-800">Zapisane projekty (tylko po zalogowaniu):</strong> po zalogowaniu kontem sklepu lub administratora ikona{' '}
              <span className="inline-flex items-center gap-1 font-semibold text-slate-800">
                <FolderOpen className="w-3.5 h-3.5 text-emerald-700" />
                folderu
              </span>{' '}
              w górnym pasku otwiera listę zapisanych zleceń sklepu z wyszukiwaniem po numerze, filtrami, szybkim otwieraniem lub pobraniem PDF.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <ScreenshotCard
              src="./help/screen-koszyk.png"
              alt="Koszyk zlecenia klienta z kilkoma projektami"
              caption="Koszyk zlecenia klienta: kilka projektów, łączna wycena, zapis pod 1 numerem, zbiorczy PDF i druk A4."
              onZoom={setZoomedImage}
            />
            <ScreenshotCard
              src="./help/screen-projekty.png"
              alt="Okno zapisanych projektów sklepu"
              caption="Zapisane projekty sklepu: wyszukiwanie po 6-cyfrowym numerze zlecenia, podgląd i eksport PDF."
              onZoom={setZoomedImage}
            />
          </div>
        </section>
      )}

      {/* 7. Panel sklepu, cenniki, import CSV i konfigurator wzorów */}
      {show('store') && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2.5 text-slate-900">
            <SlidersHorizontal className="w-5 h-5 text-emerald-700 shrink-0" />
            <h2 className="text-base font-bold">7. Panel sklepu, cenniki, import CSV i konfigurator wzorów</h2>
          </div>
          <ul className="list-disc list-inside text-sm text-slate-600 space-y-1.5 leading-relaxed">
            <li>
              <strong className="text-slate-800">Logowanie:</strong> pracownicy sklepu logują się numerem sklepu i hasłem, a administrator kontem Google (przycisk <strong className="text-slate-800">Zaloguj</strong> w prawym górnym rogu).
            </li>
            <li>
              <strong className="text-slate-800">Katalog produktów i cennik usług:</strong> ceny i opisy edytujesz bezpośrednio w tabeli (zapis automatyczny po wyjściu z pola). W zakładce <em>Cennik usług</em> znajdują się stawki za szycie, wszycie taśmy, wbijanie kółek, poszewkę na suwak (<span className="font-mono text-xs text-slate-800">49321335</span>) oraz progi skracania (<span className="font-mono text-xs text-slate-800">Skracanie do 150 / 200 / 300 cm</span>).
            </li>
            <li>
              <strong className="text-slate-800">Import CSV:</strong> masowa aktualizacja raportów sklepowych (kolumny: Referencja, kod EAN, Opis, CS zł) — dla tkanin, dodatków oraz gotowców.
            </li>
            <li>
              <strong className="text-slate-800">Konfigurator wzorów:</strong> pozwala nadpisać wzory obliczeniowe dla sklepu z obsługą funkcji <span className="font-mono text-xs text-slate-800">ceil</span>, <span className="font-mono text-xs text-slate-800">floor</span>, <span className="font-mono text-xs text-slate-800">round</span>, <span className="font-mono text-xs text-slate-800">even</span>, <span className="font-mono text-xs text-slate-800">min</span>, <span className="font-mono text-xs text-slate-800">max</span>, <span className="font-mono text-xs text-slate-800">abs</span>, <span className="font-mono text-xs text-slate-800">sqrt</span>, symulatorem zgodnym z kalkulatorem i walidacją przypadków brzegowych przed zapisem.
            </li>
          </ul>
        </section>
      )}

      {/* 8. Instalacja PWA i aktualizacje */}
      {show('pwa') && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2.5 text-slate-900">
            <Smartphone className="w-5 h-5 text-emerald-700 shrink-0" />
            <h2 className="text-base font-bold">8. Instalacja na telefonie / komputerze (PWA) i aktualizacje</h2>
          </div>
          <ol className="list-decimal list-inside text-sm text-slate-600 space-y-1.5 leading-relaxed">
            <li>
              Kliknij przycisk <strong className="text-slate-800">Instaluj</strong> / <strong className="text-slate-800">Zainstaluj PWA</strong> w górnym pasku aplikacji (Chrome / Edge) lub wybierz <strong className="text-slate-800">Dodaj do ekranu głównego</strong> w menu przeglądarki telefonu.
            </li>
            <li>
              Po instalacji aplikacja Szycie+ uruchamia się z ikony na pulpicie telefonu na pełnym ekranie jak natywna aplikacja mobilna i zachowuje dostęp do zapisanych danych przy chwilowym braku zasięgu.
            </li>
            <li>
              <strong className="text-slate-800">Powiadomienia o aktualizacjach:</strong> gdy opublikujemy nową wersję Szycie+, na dole ekranu pojawi się pasek <em>„Dostępna nowa wersja aplikacji”</em> — kliknij <strong className="text-slate-800">Aktualizuj teraz</strong>, aby od razu wczytać zmiany.
            </li>
          </ol>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <ScreenshotCard
              src="./help/screen-pwa-mobile-1.png"
              alt="Widok mobilny Szycie+ z zieloną ikoną instalacji PWA w górnym pasku"
              caption="Krok 1: Na telefonie kliknij zieloną ikonę pobierania w górnym pasku (lub „Dodaj do ekranu głównego” w menu przeglądarki)."
              onZoom={setZoomedImage}
              compact
            />
            <ScreenshotCard
              src="./help/screen-pwa-mobile-2.png"
              alt="Widok mobilny kalkulatora Szycie+ po uruchomieniu na telefonie"
              caption="Krok 2: Szycie+ działa w pełnym widoku mobilnym — z szybkim kosztorysem, skanerem EAN i schematem technicznym."
              onZoom={setZoomedImage}
              compact
            />
          </div>
        </section>
      )}

      {/* Support */}
      <section className="bg-slate-900 text-white rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <BookOpen className="w-5 h-5 text-emerald-400 shrink-0" />
          <div className="min-w-0">
            <div className="text-sm font-semibold">Potrzebujesz dostępu dla sklepu lub wsparcia?</div>
            <div className="text-xs text-slate-300 mt-0.5">
              Skontaktuj się z administratorem systemu w sprawie danych logowania sklepu lub uwag do działania aplikacji.
            </div>
          </div>
        </div>
        <a
          href="mailto:baluch.arek@gmail.com"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Mail className="w-3.5 h-3.5" />
          <span>baluch.arek@gmail.com</span>
        </a>
      </section>

      {/* Nowości i przydatne skróty */}
      <section className="bg-emerald-50/60 border border-emerald-200 rounded-xl p-5 space-y-2.5 text-xs text-slate-700">
        <h2 className="text-sm font-bold text-emerald-950">
          Nowe narzędzia i skróty pracy
        </h2>
        <ul className="space-y-1.5 list-disc pl-5 leading-relaxed">
          <li>
            <strong>Uwagi dla krawcowej + Uwagi dla admina:</strong> każdy formularz ma ponownie pole uwag drukowanych na zleceniu A4/PDF oraz zwijany przycisk zgłoszenia problemu dla administratora (rozwija się automatycznie, jeśli dana opcja ma zapisaną notatkę). Administrator widzi wszystkie zgłoszenia w oknie <strong>Skrzynka uwag</strong>.
          </li>
          <li>
            <strong>Trwały koszyk klienta:</strong> roboczy koszyk zapisuje się lokalnie w przeglądarce (nie znika po zamknięciu karty). Każdą pozycję możesz teraz <strong>zduplikować</strong> (np. na kolejne okno), <strong>otworzyć do edycji w kalkulatorze</strong> lub <strong>udostępnić</strong> podsumowaniem tekstowym.
          </li>
          <li>
            <strong>Zapisane projekty i filtry:</strong> lista zleceń ma szybkie filtry (<em>Aktywne, W szyciu, Gotowe, Zarchiwizowane, &gt; 6 mies., Koszyk, Poszewka, Niestandardowa</em>), sortowanie, zbiorczą archiwizację zleceń starszych niż 6 miesięcy, generowanie sugerowanego 6-cyfrowego numeru oraz opcjonalną etykietę zlecenia i planowany termin odbioru (nie wpisuj numeru telefonu).
          </li>
          <li>
            <strong>Katalog i raport KPI:</strong> w katalogu dostępny jest <strong>Eksport CSV</strong> (kopia zapasowa do Excela) oraz ostrzeżenia o brakujących cenach. Administrator może też wczytać raport KPI i gotowości wszystkich sklepów w panelu <em>Sklepy i dostępy</em>.
          </li>
          <li>
            <strong>Rysunki techniczne w PDF z archiwum:</strong> pobierając PDF z listy <em>Zapisane projekty</em> (także dla zapisanych koszyków i poszewek), aplikacja automatycznie odtwarza czarno-biały rysunek techniczny na podstawie zapisanych wymiarów — bez dodatkowego obciążania bazy.
          </li>
          <li>
            <strong>Ostatnio używane tkaniny i szybkie wymiary:</strong> w kalkulatorze pojawiły się klikalne skróty 4 ostatnich tkanin sklepu oraz typowe wymiary (<em>140×250, 200×250, 300×250, 400×250</em> / docelowe wysokości skracania).
          </li>
          <li>
            <strong>Synchronizacja starych wzorów:</strong> jeśli w bazie znajdują się jeszcze starsze wzory (np. sprzed trybu „na płasko”), w <em>Konfiguratorze wzorów</em> pojawi się żółty pasek z przyciskiem jednorazowej aktualizacji wpisów w Firestore.
          </li>
          <li>
            <strong>Skrót klawiaturowy:</strong> w głównym kalkulatorze kombinacja <kbd className="px-1.5 py-0.5 rounded bg-white border border-slate-300 font-mono-num text-[11px]">Ctrl+Enter</kbd> (<kbd className="px-1.5 py-0.5 rounded bg-white border border-slate-300 font-mono-num text-[11px]">⌘+Enter</kbd> na Mac) szybko przelicza wycenę.
          </li>
        </ul>
      </section>

      {/* Lightbox modal for full-screen screenshot zoom */}
      {zoomedImage && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-xs flex flex-col items-center justify-center p-3 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={zoomedImage.alt}
          onClick={() => setZoomedImage(null)}
        >
          <div
            className="max-w-6xl w-full flex flex-col gap-2"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 text-white">
              <p className="text-xs sm:text-sm text-slate-200 truncate">{zoomedImage.caption}</p>
              <button
                type="button"
                onClick={() => setZoomedImage(null)}
                className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors shrink-0"
                aria-label="Zamknij powiększenie"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="bg-white rounded-xl overflow-hidden shadow-2xl max-h-[82vh] flex items-center justify-center">
              <img
                src={zoomedImage.src}
                alt={zoomedImage.alt}
                className="max-w-full max-h-[82vh] object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
