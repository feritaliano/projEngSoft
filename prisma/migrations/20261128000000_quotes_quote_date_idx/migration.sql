-- 28/11/2026: índice em quotes(quote_date) para a consulta do último pregão (findFirst ORDER BY quote_date DESC).
-- Medição do K7 com quotes no tamanho de mercado: ~30 ms sem o índice, 0,07 ms com ele. A PK (asset_id, quote_date)
-- não serve a essa consulta, porque quote_date é a segunda coluna.
-- Gerada por `prisma migrate diff` a partir de prisma/schema.prisma, sem ajustes à mão.

-- CreateIndex
CREATE INDEX "quotes_quote_date_idx" ON "quotes"("quote_date");
