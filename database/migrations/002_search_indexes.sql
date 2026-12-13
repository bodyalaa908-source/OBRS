-- OBRS migration 002: indexes that speed up the keyword search (NFR-P2) and price filtering.
ALTER TABLE listings ADD KEY idx_listings_title (title);
ALTER TABLE listings ADD KEY idx_listings_author (author);
ALTER TABLE listings ADD KEY idx_listings_isbn (isbn);
ALTER TABLE listings ADD KEY idx_listings_price (price);
