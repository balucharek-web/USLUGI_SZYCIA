-- phpMyAdmin SQL Dump
-- version 4.9.11
-- https://www.phpmyadmin.net/
--
-- Host: 127.0.0.1:3306
-- Czas generowania: 23 Lut 2026, 07:39
-- Wersja serwera: 10.11.14-MariaDB-0+deb12u2
-- Wersja PHP: 7.4.33

SET SQL_MODE = "NO_AUTO_VALUE_ON_ZERO";
SET AUTOCOMMIT = 0;
START TRANSACTION;
SET time_zone = "+00:00";


/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!40101 SET NAMES utf8mb4 */;

--
-- Baza danych: `dekoracje`
--

-- --------------------------------------------------------

--
-- Struktura tabeli dla tabeli `sklepy`
--

CREATE TABLE `sklepy` (
  `id` int(11) NOT NULL,
  `numer` char(3) NOT NULL,
  `nazwa` varchar(255) NOT NULL,
  `haslo` varchar(255) NOT NULL,
  `role` varchar(20) DEFAULT NULL
) ENGINE=MyISAM DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Zrzut danych tabeli `sklepy`
--

INSERT INTO `sklepy` (`id`, `numer`, `nazwa`, `haslo`, `role`) VALUES
(75, '075', 'ANDRYCHÓW', '$2y$10$rpTXqNlEOkEtJTZJJgEdSOP/6bG2LKg5U4n6VlRFk.lkpOMbDuURy', 'store'),
(38, '038', 'MIKOŁÓW', '$2y$10$1bKlhPkM5M2aWg1QdLEgheq2QMkIdn2Olt1Pl8PSySOdfg7o5nsci', 'store'),
(9, '009', 'BIELSKO-BIAŁA', '$2y$10$M.3pliKhWq.mmMahN7xttOdeBWhy7dkG9xL1a2rgAFp7aj4h1YszW', 'store'),
(24, '024', 'CZĘSTOCHOWA', '$2y$10$7ycsX/59A49n/i2qmnsbauhlFWjodOJ6MoSaA9t8yJRgMff746c4u', 'store'),
(4, '004', 'SOSNOWIEC', '$2y$10$lGZQ3UKJxtlnRLijgkUnbePSzwAenIOhvjdaL0VuyPfcgkO2cqwjK', 'store'),
(84, 'ADM', 'Administrator', '$2y$10$KrYJoPgSJ7S52RRtjO5EIuYF/Xf85A/0e.FaypiEaFPbEZfaTk88O', 'admin');

--
-- Indeksy dla zrzutów tabel
--

--
-- Indeksy dla tabeli `sklepy`
--
ALTER TABLE `sklepy`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `numer` (`numer`);

--
-- AUTO_INCREMENT dla zrzuconych tabel
--

--
-- AUTO_INCREMENT dla tabeli `sklepy`
--
ALTER TABLE `sklepy`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=85;
COMMIT;

/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
