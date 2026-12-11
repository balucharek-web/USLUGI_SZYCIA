# Aplikacja Krawiecka — Szycie+ (Firebase + React + PWA)

Nowoczesna, bezserwerowa (statyczna) wersja kalkulatora usług szycia firan i zasłon oraz panelu sklepowego, przepisana z PHP/MySQL na **React + TypeScript + Vite + Tailwind CSS + Firebase (Firestore & Google Auth)** z pełnym wsparciem **PWA** oraz gotowością do wdrożenia na **GitHub Pages**.

## Funkcjonalności

- **Kalkulator szycia (2 typy × 5 stylów)**: Zasłony i Firany w stylach Kółka, Żabki, Szelki, Taśma i Tunel, z wyszukiwaniem tkanin i taśm (referencja / EAN / nazwa), doborem opcjonalnych nici, edytowalnymi polami ceny i ilości w tabeli kosztorysu oraz bezpiecznym parserem matematycznym `SafeMathParser`.
- **Rysunek techniczny SVG, druk A4 i eksport PDF**: Dynamiczny schemat techniczny wymiarów i zawieszenia, wydruk A4 oraz generowanie pliku PDF po stronie przeglądarki (`jsPDF`).
- **Archiwum zleceń**: Zapisywanie zleceń pod 6-cyfrowym numerem w ustrukturyzowanym JSON-ie w Firestore (zero podatności Stored XSS), ponowne wczytywanie do kalkulatora, archiwizacja oraz oznaczanie zleceń starszych niż 6 miesięcy.
- **Panel sklepu i import CSV**: Zarządzanie wszystkimi 7 kategoriami produktów (`Zasłony`, `Firany`, `Taśmy marszczące`, `Kółka do zasłon`, `Taśmy do kółek`, `Nici`, `Cennik usług`) z zapisem po wyjściu z komórki oraz masowym importem raportów CSV.
- **Konfigurator wzorów obliczeniowych**: Wzory globalne oraz lokalne nadpisania dla poszczególnych sklepów, klawiatura matematyczna, chipy zmiennych, symulator testowy na żywo i klonowanie wzorów globalnych do sklepu.
- **Bezpieczeństwo i RBAC**: Logowanie Google (Firebase Auth), role `admin` / `store` / `viewer`, izolacja danych między sklepami i zweryfikowane reguły bezpieczeństwa `firestore.rules`.

## Pierwsze uruchomienie

1. Zaloguj się kontem administratora Google (`baluch.arek@gmail.com`).
2. Na ekranie startowym (lub w zakładce **Sklepy i dostępy**) kliknij **Załaduj dane startowe z bazy**, aby załadować 5 sklepów (`004 Sosnowiec`, `009 Bielsko-Biała`, `024 Częstochowa`, `038 Mikołów`, `075 Andrychów`), 36 wzorów globalnych oraz przykładowy katalog tkanin i cennik usług.
3. Aby dodać pracownika, poproś go o jednorazowe zalogowanie się przez Google — jego konto pojawi się w zakładce **Sklepy i dostępy**, gdzie możesz przypisać mu rolę (`viewer` / `store` / `admin`) oraz sklep.

## Wdrożenie na GitHub Pages

Projekt jest skonfigurowany z relatywnymi ścieżkami (`base: './'` w `vite.config.ts`), dzięki czemu działa z dowolnego podkatalogu GitHub Pages (`https://<uzytkownik>.github.io/<repozytorium>/`).

1. Zbuduj statyczną paczkę:
   ```bash
   npm install
   npm run build
   ```
2. Opublikuj zawartość katalogu `dist/` na GitHub Pages (np. przez GitHub Actions lub gałąź `gh-pages`).
3. W **Firebase Console → Authentication → Settings → Authorized domains** dodaj swoją domenę `<uzytkownik>.github.io`, aby logowanie Google działało poprawnie z GitHub Pages.
