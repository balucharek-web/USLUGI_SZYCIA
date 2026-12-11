import { BookOpen, Mail, Smartphone, Calculator, SlidersHorizontal } from 'lucide-react';

export function HelpView() {
  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-xl font-bold text-slate-900 tracking-tight">
          Pomoc i instrukcja obsługi
        </h1>
        <p className="text-sm text-slate-500">
          Przewodnik po aplikacji Szycie+ (wersja chmurowa Firebase + PWA)
        </p>
      </div>

      {/* Section 1: PWA Install */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2.5 text-slate-900">
          <Smartphone className="w-5 h-5 text-emerald-700" />
          <h2 className="text-base font-bold">1. Instalacja aplikacji na telefonie lub komputerze (PWA)</h2>
        </div>
        <p className="text-sm text-slate-600 leading-relaxed">
          Aplikacja działa jako Progressive Web App — możesz ją zainstalować bezpośrednio z przeglądarki Chrome, Edge lub Safari bez pobierania ze sklepu. Kliknij przycisk „Zainstaluj PWA” w górnym pasku lub wybierz „Dodaj do ekranu głównego” w menu przeglądarki.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <figure className="border border-slate-200 rounded-lg overflow-hidden bg-slate-50">
            <img
              src="./help/instal-one.jpeg"
              alt="Instalacja aplikacji krok 1"
              className="w-full h-52 object-contain bg-white p-2"
              loading="lazy"
            />
            <figcaption className="px-3 py-2 text-xs text-slate-600 border-t border-slate-200">
              Krok 1: Otwórz menu przeglądarki lub kliknij ikonę instalacji w pasku adresu.
            </figcaption>
          </figure>
          <figure className="border border-slate-200 rounded-lg overflow-hidden bg-slate-50">
            <img
              src="./help/install-two.jpg"
              alt="Instalacja aplikacji krok 2"
              className="w-full h-52 object-contain bg-white p-2"
              loading="lazy"
            />
            <figcaption className="px-3 py-2 text-xs text-slate-600 border-t border-slate-200">
              Krok 2: Potwierdź „Zainstaluj”, aby uzyskać szybki dostęp z pulpitu i tryb offline.
            </figcaption>
          </figure>
        </div>
      </section>

      {/* Section 2: Calculator & PDF */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2.5 text-slate-900">
          <Calculator className="w-5 h-5 text-emerald-700" />
          <h2 className="text-base font-bold">2. Tworzenie wyceny, korekta i zapis zlecenia</h2>
        </div>
        <ol className="list-decimal list-inside text-sm text-slate-600 space-y-1.5">
          <li>Wybierz typ dekoracji (Zasłony lub Firany) oraz styl zawieszenia (Kółka, Żabki, Szelki, Taśma, Tunel).</li>
          <li>Wyszukaj tkaninę po referencji, kodzie EAN lub nazwie i wpisz wymiary klienta.</li>
          <li>Kliknij „Oblicz wycenę” — tabela wyliczy zużycie tkaniny, usług szycia i dodatków oraz narysuje schemat techniczny.</li>
          <li>W razie potrzeby skoryguj cenę jednostkową lub ilość bezpośrednio w tabeli (zmienione pola podświetlą się na żółto).</li>
          <li>Kliknij „Zapisz zlecenie” i podaj 6-cyfrowy numer zlecenia lub wygeneruj gotowy wydruk A4 / PDF.</li>
        </ol>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <img
            src="./help/GENERATE-ONE.png"
            alt="Konfiguracja wyceny"
            className="w-full h-44 object-contain bg-slate-50 border border-slate-200 rounded-lg p-1.5"
            loading="lazy"
          />
          <img
            src="./help/GENERATE-TWO.png"
            alt="Tabela kosztorysu"
            className="w-full h-44 object-contain bg-slate-50 border border-slate-200 rounded-lg p-1.5"
            loading="lazy"
          />
          <img
            src="./help/generate-tree.png"
            alt="Zapis i wydruk zlecenia"
            className="w-full h-44 object-contain bg-slate-50 border border-slate-200 rounded-lg p-1.5"
            loading="lazy"
          />
        </div>
      </section>

      {/* Section 3: Store Panel & CSV */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2.5 text-slate-900">
          <SlidersHorizontal className="w-5 h-5 text-emerald-700" />
          <h2 className="text-base font-bold">3. Panel sklepu, import CSV i konfigurator wzorów</h2>
        </div>
        <p className="text-sm text-slate-600 leading-relaxed">
          W zakładce „Katalog produktów” możesz edytować ceny i opisy bezpośrednio w tabeli (zmiana zapisuje się automatycznie po wyjściu z pola) oraz masowo importować raporty CSV z systemu sklepowego (kolumny: Referencja, kod EAN, Opis, CS zł). Konfigurator wzorów pozwala nadpisać globalne formuły obliczeniowe dla wybranego sklepu i przetestować wynik na żywo.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <img
            src="./help/panel-one.png"
            alt="Panel produktów"
            className="w-full h-44 object-contain bg-slate-50 border border-slate-200 rounded-lg p-1.5"
            loading="lazy"
          />
          <img
            src="./help/panel-two.png"
            alt="Import CSV"
            className="w-full h-44 object-contain bg-slate-50 border border-slate-200 rounded-lg p-1.5"
            loading="lazy"
          />
          <img
            src="./help/panel-tree.png"
            alt="Konfigurator wzorów"
            className="w-full h-44 object-contain bg-slate-50 border border-slate-200 rounded-lg p-1.5"
            loading="lazy"
          />
        </div>
      </section>

      {/* Support */}
      <section className="bg-slate-900 text-white rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <BookOpen className="w-5 h-5 text-emerald-400 shrink-0" />
          <div>
            <div className="text-sm font-semibold">Potrzebujesz dostępu do sklepu lub wsparcia?</div>
            <div className="text-xs text-slate-300">
              Skontaktuj się z administratorem systemu w celu przypisania konta Google do właściwego sklepu.
            </div>
          </div>
        </div>
        <a
          href="mailto:baluch.arek@gmail.com"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 rounded-lg transition-colors"
        >
          <Mail className="w-3.5 h-3.5" />
          <span>baluch.arek@gmail.com</span>
        </a>
      </section>
    </div>
  );
}
