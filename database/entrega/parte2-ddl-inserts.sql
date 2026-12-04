-- Carteira B3: trabalho de Banco de Dados, Parte 2. PostgreSQL 16.
-- Criação das relações e inserção dos dados. Uso, num banco vazio:
-- psql -v ON_ERROR_STOP=1 -d <banco> -f parte2-ddl-inserts.sql

SET client_encoding = 'UTF8'; -- acentos certos também no psql do Windows
SET timezone = 'America/Sao_Paulo';

-- ============================================================ Criação das relações

CREATE EXTENSION IF NOT EXISTS citext; -- e-mail sem diferenciar maiúsculas

CREATE TYPE analysis_asset_type AS ENUM ('STOCK', 'FII');
CREATE TYPE asset_type AS ENUM ('STOCK', 'FII', 'ETF', 'BDR', 'FIXED_INCOME', 'CRYPTO');
CREATE TYPE bdr_program AS ENUM ('DRN', 'DR1', 'DR2', 'DR3', 'DRE');
CREATE TYPE corporate_event_type AS ENUM ('SPLIT', 'REVERSE_SPLIT', 'BONUS');
CREATE TYPE data_source AS ENUM ('B3', 'MANUAL');
CREATE TYPE filing_type AS ENUM ('DFP', 'ITR');
CREATE TYPE goal_type AS ENUM ('NET_WORTH', 'MONTHLY_INCOME');
CREATE TYPE import_batch_status AS ENUM ('PENDING', 'CONFIRMED', 'DISCARDED');
CREATE TYPE income_type AS ENUM ('DIVIDEND', 'JCP', 'FII_INCOME');
CREATE TYPE index_code AS ENUM ('CDI', 'SELIC', 'IPCA', 'IBOV', 'IGPM');
CREATE TYPE index_periodicity AS ENUM ('DAILY', 'MONTHLY');
CREATE TYPE index_unit AS ENUM ('RATE_PERCENT', 'POINTS');
CREATE TYPE indicator_group AS ENUM ('VALUATION', 'EFFICIENCY', 'PROFITABILITY', 'DEBT', 'GROWTH', 'FII');
CREATE TYPE indicator_unit AS ENUM ('RATIO', 'PERCENT', 'CURRENCY');
CREATE TYPE issuer_kind AS ENUM ('COMPANY', 'FUND', 'FOREIGN', 'GOVERNMENT');
CREATE TYPE operation_type AS ENUM ('BUY', 'SELL');
CREATE TYPE price_direction AS ENUM ('ABOVE', 'BELOW');
CREATE TYPE property_class AS ENUM ('RENT_FINISHED', 'RENT_UNDER_CONSTRUCTION', 'SALE_FINISHED', 'SALE_UNDER_CONSTRUCTION');
CREATE TYPE share_class AS ENUM ('ON', 'PN', 'PNA', 'PNB', 'PNC', 'PND', 'PNV', 'PRA', 'PRB', 'UNIT');
CREATE TYPE sort_direction AS ENUM ('ASC', 'DESC');
CREATE TYPE statement_scope AS ENUM ('INDIVIDUAL', 'CONSOLIDATED');
CREATE TYPE tax_category_code AS ENUM ('COMMON_STOCK', 'COMMON_OTHER', 'DAY_TRADE', 'FII');

CREATE TABLE sectors (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  parent_id uuid,
  name varchar(150) NOT NULL,
  CONSTRAINT sectors_pkey PRIMARY KEY (id),
  CONSTRAINT sectors_parent_id_name_key UNIQUE (parent_id, name),
  CONSTRAINT sectors_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES sectors(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT sectors_parent_check CHECK ((parent_id IS NULL) OR (parent_id <> id))
);

CREATE TABLE issuers (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  sector_id uuid,
  name varchar(150) NOT NULL,
  kind issuer_kind NOT NULL,
  cnpj char(14),
  cvm_code varchar(10),
  CONSTRAINT issuers_pkey PRIMARY KEY (id),
  CONSTRAINT issuers_cnpj_key UNIQUE (cnpj),
  CONSTRAINT issuers_cvm_code_key UNIQUE (cvm_code),
  CONSTRAINT issuers_sector_id_fkey FOREIGN KEY (sector_id) REFERENCES sectors(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT issuers_cnpj_check CHECK ((cnpj IS NULL) OR (cnpj ~ '^[0-9]{14}$'))
);

CREATE TABLE assets (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  issuer_id uuid,
  ticker varchar(12),
  isin char(12),
  type asset_type NOT NULL,
  share_class share_class,
  is_active boolean DEFAULT true NOT NULL,
  bdr_program bdr_program,
  CONSTRAINT assets_pkey PRIMARY KEY (id),
  CONSTRAINT assets_isin_key UNIQUE (isin),
  CONSTRAINT assets_ticker_key UNIQUE (ticker),
  CONSTRAINT assets_issuer_id_fkey FOREIGN KEY (issuer_id) REFERENCES issuers(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT assets_bdr_program_check CHECK ((bdr_program IS NOT NULL) = (type = 'BDR')),
  CONSTRAINT assets_isin_check CHECK (((isin IS NULL) OR (isin ~ '^[A-Z]{2}[A-Z0-9]{9}[0-9]$')) AND CASE type WHEN 'FIXED_INCOME' THEN true WHEN 'CRYPTO' THEN (isin IS NULL) ELSE (isin IS NOT NULL) END),
  CONSTRAINT assets_issuer_check CHECK ((issuer_id IS NULL) = (type = 'CRYPTO')),
  CONSTRAINT assets_share_class_check CHECK ((share_class IS NULL) OR (type = 'STOCK')),
  CONSTRAINT assets_ticker_check CHECK (CASE type WHEN 'FIXED_INCOME' THEN (ticker IS NULL) WHEN 'CRYPTO' THEN ((ticker IS NOT NULL) AND (ticker ~ '^[A-Z0-9]{2,10}$')) ELSE ((ticker IS NOT NULL) AND (ticker ~ '^[A-Z0-9]{4}[0-9]{1,2}$')) END)
);

CREATE TABLE brokers (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  name varchar(150) NOT NULL,
  cnpj char(14),
  CONSTRAINT brokers_pkey PRIMARY KEY (id),
  CONSTRAINT brokers_cnpj_key UNIQUE (cnpj),
  CONSTRAINT brokers_cnpj_check CHECK ((cnpj IS NULL) OR (cnpj ~ '^[0-9]{14}$'))
);

CREATE TABLE corporate_events (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  asset_id uuid NOT NULL,
  type corporate_event_type NOT NULL,
  ex_date date NOT NULL,
  ratio_from numeric(20,8) NOT NULL,
  ratio_to numeric(20,8) NOT NULL,
  bonus_unit_cost numeric(20,8),
  source data_source NOT NULL,
  CONSTRAINT corporate_events_pkey PRIMARY KEY (id),
  CONSTRAINT corporate_events_asset_id_type_ex_date_key UNIQUE (asset_id, type, ex_date),
  CONSTRAINT corporate_events_asset_id_fkey FOREIGN KEY (asset_id) REFERENCES assets(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT corporate_events_bonus_cost_check CHECK (((type = 'BONUS') = (bonus_unit_cost IS NOT NULL)) AND ((bonus_unit_cost IS NULL) OR (bonus_unit_cost >= 0))),
  CONSTRAINT corporate_events_direction_check CHECK (((type = 'SPLIT') AND (ratio_to > ratio_from)) OR ((type = 'REVERSE_SPLIT') AND (ratio_to < ratio_from)) OR ((type = 'BONUS') AND (ratio_to > ratio_from))),
  CONSTRAINT corporate_events_ratio_check CHECK ((ratio_from > 0) AND (ratio_to > 0))
);

CREATE TABLE corporate_filings (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  issuer_id uuid NOT NULL,
  category varchar(100) NOT NULL,
  subject varchar(500) NOT NULL,
  reference_date date NOT NULL,
  delivered_at timestamptz(3) NOT NULL,
  document_url varchar(500) NOT NULL,
  cvm_protocol varchar(30) NOT NULL,
  CONSTRAINT corporate_filings_pkey PRIMARY KEY (id),
  CONSTRAINT corporate_filings_cvm_protocol_key UNIQUE (cvm_protocol),
  CONSTRAINT corporate_filings_issuer_id_fkey FOREIGN KEY (issuer_id) REFERENCES issuers(id) ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE crypto_assets (
  asset_id uuid NOT NULL,
  name varchar(100) NOT NULL,
  CONSTRAINT crypto_assets_pkey PRIMARY KEY (asset_id),
  CONSTRAINT crypto_assets_asset_id_fkey FOREIGN KEY (asset_id) REFERENCES assets(id) ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE TABLE crypto_prices (
  asset_id uuid NOT NULL,
  price_date date NOT NULL,
  reference_price numeric(20,8) NOT NULL,
  CONSTRAINT crypto_prices_pkey PRIMARY KEY (asset_id, price_date),
  CONSTRAINT crypto_prices_asset_id_fkey FOREIGN KEY (asset_id) REFERENCES crypto_assets(asset_id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT crypto_prices_reference_price_check CHECK (reference_price > 0)
);

CREATE TABLE users (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  name varchar(150) NOT NULL,
  email citext NOT NULL,
  password_hash varchar(255) NOT NULL,
  created_at timestamptz(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
  CONSTRAINT users_pkey PRIMARY KEY (id),
  CONSTRAINT users_email_key UNIQUE (email)
);

CREATE TABLE darfs (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  reference_month date NOT NULL,
  amount_paid numeric(18,2),
  paid_at date,
  CONSTRAINT darfs_pkey PRIMARY KEY (id),
  CONSTRAINT darfs_user_id_reference_month_key UNIQUE (user_id, reference_month),
  CONSTRAINT darfs_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT darfs_month_check CHECK (reference_month = (date_trunc('month', reference_month))::date),
  CONSTRAINT darfs_payment_check CHECK (((amount_paid IS NULL) = (paid_at IS NULL)) AND ((amount_paid IS NULL) OR (amount_paid > 0)))
);

CREATE TABLE economic_indexes (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  code index_code NOT NULL,
  name varchar(150) NOT NULL,
  periodicity index_periodicity NOT NULL,
  unit index_unit NOT NULL,
  source varchar(100) NOT NULL,
  CONSTRAINT economic_indexes_pkey PRIMARY KEY (id),
  CONSTRAINT economic_indexes_code_key UNIQUE (code)
);

CREATE TABLE fii_monthly_reports (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  issuer_id uuid NOT NULL,
  reference_month date NOT NULL,
  version integer NOT NULL,
  net_worth numeric(18,2) NOT NULL,
  shares_outstanding bigint NOT NULL,
  shareholders_count integer NOT NULL,
  dividend_yield_month numeric(10,8) NOT NULL,
  CONSTRAINT fii_monthly_reports_pkey PRIMARY KEY (id),
  CONSTRAINT fii_monthly_reports_issuer_id_reference_month_key UNIQUE (issuer_id, reference_month),
  CONSTRAINT fii_monthly_reports_issuer_id_fkey FOREIGN KEY (issuer_id) REFERENCES issuers(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fii_monthly_reports_month_check CHECK (reference_month = (date_trunc('month', reference_month))::date),
  CONSTRAINT fii_monthly_reports_values_check CHECK ((shares_outstanding > 0) AND (shareholders_count >= 0)),
  CONSTRAINT fii_monthly_reports_version_check CHECK (version >= 1)
);

CREATE TABLE fii_quarterly_reports (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  issuer_id uuid NOT NULL,
  reference_date date NOT NULL,
  version integer NOT NULL,
  CONSTRAINT fii_quarterly_reports_pkey PRIMARY KEY (id),
  CONSTRAINT fii_quarterly_reports_issuer_id_reference_date_key UNIQUE (issuer_id, reference_date),
  CONSTRAINT fii_quarterly_reports_issuer_id_fkey FOREIGN KEY (issuer_id) REFERENCES issuers(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fii_quarterly_reports_version_check CHECK (version >= 1)
);

CREATE TABLE fii_report_properties (
  fii_quarterly_report_id uuid NOT NULL,
  item_number integer NOT NULL,
  name varchar(255) NOT NULL,
  address varchar(255) NOT NULL,
  property_class property_class NOT NULL,
  area numeric(14,2),
  vacancy_rate numeric(10,8),
  delinquency_rate numeric(10,8),
  revenue_share numeric(10,8),
  leased_rate numeric(10,8),
  CONSTRAINT fii_report_properties_pkey PRIMARY KEY (fii_quarterly_report_id, item_number),
  CONSTRAINT fii_report_properties_fii_quarterly_report_id_fkey FOREIGN KEY (fii_quarterly_report_id) REFERENCES fii_quarterly_reports(id) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fii_report_properties_area_check CHECK ((area IS NULL) OR (area > 0)),
  CONSTRAINT fii_report_properties_item_number_check CHECK (item_number >= 1),
  CONSTRAINT fii_report_properties_leased_class_check CHECK ((leased_rate IS NULL) OR (property_class = 'RENT_UNDER_CONSTRUCTION')),
  CONSTRAINT fii_report_properties_rates_check CHECK (((vacancy_rate IS NULL) OR ((vacancy_rate >= 0) AND (vacancy_rate <= 1))) AND ((delinquency_rate IS NULL) OR ((delinquency_rate >= 0) AND (delinquency_rate <= 1))) AND ((revenue_share IS NULL) OR ((revenue_share >= 0) AND (revenue_share <= 1))) AND ((leased_rate IS NULL) OR ((leased_rate >= 0) AND (leased_rate <= 1)))),
  CONSTRAINT fii_report_properties_vacancy_class_check CHECK ((vacancy_rate IS NULL) OR (property_class = 'RENT_FINISHED'))
);

CREATE TABLE financial_statements (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  issuer_id uuid NOT NULL,
  filing_type filing_type NOT NULL,
  fiscal_year_start date NOT NULL,
  period_end date NOT NULL,
  version integer NOT NULL,
  filed_at timestamptz(3) NOT NULL,
  common_shares bigint NOT NULL,
  preferred_shares bigint NOT NULL,
  treasury_common bigint NOT NULL,
  treasury_preferred bigint NOT NULL,
  CONSTRAINT financial_statements_pkey PRIMARY KEY (id),
  CONSTRAINT financial_statements_issuer_id_period_end_key UNIQUE (issuer_id, period_end),
  CONSTRAINT financial_statements_issuer_id_fkey FOREIGN KEY (issuer_id) REFERENCES issuers(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT financial_statements_period_check CHECK (period_end > fiscal_year_start),
  CONSTRAINT financial_statements_shares_check CHECK ((common_shares >= 0) AND (preferred_shares >= 0) AND (treasury_common >= 0) AND (treasury_preferred >= 0)),
  CONSTRAINT financial_statements_version_check CHECK (version >= 1)
);

CREATE TABLE fixed_income_types (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  economic_index_id uuid,
  name varchar(100) NOT NULL,
  semiannual_interest boolean NOT NULL,
  CONSTRAINT fixed_income_types_pkey PRIMARY KEY (id),
  CONSTRAINT fixed_income_types_name_key UNIQUE (name),
  CONSTRAINT fixed_income_types_economic_index_id_fkey FOREIGN KEY (economic_index_id) REFERENCES economic_indexes(id) ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE fixed_income_bonds (
  asset_id uuid NOT NULL,
  fixed_income_type_id uuid NOT NULL,
  maturity_date date NOT NULL,
  CONSTRAINT fixed_income_bonds_pkey PRIMARY KEY (asset_id),
  CONSTRAINT fixed_income_bonds_type_maturity_key UNIQUE (fixed_income_type_id, maturity_date),
  CONSTRAINT fixed_income_bonds_asset_id_fkey FOREIGN KEY (asset_id) REFERENCES assets(id) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fixed_income_bonds_fixed_income_type_id_fkey FOREIGN KEY (fixed_income_type_id) REFERENCES fixed_income_types(id) ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE fixed_income_prices (
  asset_id uuid NOT NULL,
  base_date date NOT NULL,
  buy_rate numeric(10,8),
  sell_rate numeric(10,8),
  buy_price numeric(20,8),
  sell_price numeric(20,8),
  CONSTRAINT fixed_income_prices_pkey PRIMARY KEY (asset_id, base_date),
  CONSTRAINT fixed_income_prices_asset_id_fkey FOREIGN KEY (asset_id) REFERENCES fixed_income_bonds(asset_id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fixed_income_prices_any_value_check CHECK (num_nonnulls(buy_rate, sell_rate, buy_price, sell_price) >= 1),
  CONSTRAINT fixed_income_prices_prices_check CHECK (((buy_price IS NULL) OR (buy_price > 0)) AND ((sell_price IS NULL) OR (sell_price > 0))),
  CONSTRAINT fixed_income_prices_rates_check CHECK (((buy_rate IS NULL) OR ((buy_rate >= -1) AND (buy_rate <= 1))) AND ((sell_rate IS NULL) OR ((sell_rate >= -1) AND (sell_rate <= 1))))
);

CREATE TABLE portfolios (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  name varchar(150) NOT NULL,
  created_at timestamptz(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
  CONSTRAINT portfolios_pkey PRIMARY KEY (id),
  CONSTRAINT portfolios_user_id_name_key UNIQUE (user_id, name),
  CONSTRAINT portfolios_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE TABLE import_batches (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  portfolio_id uuid NOT NULL,
  file_name varchar(255) NOT NULL,
  file_sha256 char(64) NOT NULL,
  status import_batch_status DEFAULT 'PENDING' NOT NULL,
  row_count integer NOT NULL,
  imported_at timestamptz(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
  confirmed_at timestamptz(3),
  CONSTRAINT import_batches_pkey PRIMARY KEY (id),
  CONSTRAINT import_batches_portfolio_id_file_sha256_key UNIQUE (portfolio_id, file_sha256),
  CONSTRAINT import_batches_portfolio_id_fkey FOREIGN KEY (portfolio_id) REFERENCES portfolios(id) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT import_batches_confirmed_at_check CHECK ((status = 'CONFIRMED') = (confirmed_at IS NOT NULL)),
  CONSTRAINT import_batches_file_sha256_check CHECK (file_sha256 ~ '^[0-9a-f]{64}$'),
  CONSTRAINT import_batches_row_count_check CHECK (row_count >= 0)
);

CREATE TABLE income_distributions (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  asset_id uuid NOT NULL,
  type income_type NOT NULL,
  record_date date NOT NULL,
  payment_date date,
  amount_per_share numeric(20,8) NOT NULL,
  source varchar(50) NOT NULL,
  CONSTRAINT income_distributions_pkey PRIMARY KEY (id),
  CONSTRAINT income_distributions_asset_id_fkey FOREIGN KEY (asset_id) REFERENCES assets(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT income_distributions_amount_check CHECK (amount_per_share > 0),
  CONSTRAINT income_distributions_dates_check CHECK ((payment_date IS NULL) OR (payment_date >= record_date))
);

CREATE TABLE index_values (
  economic_index_id uuid NOT NULL,
  reference_date date NOT NULL,
  value numeric(20,8) NOT NULL,
  CONSTRAINT index_values_pkey PRIMARY KEY (economic_index_id, reference_date),
  CONSTRAINT index_values_economic_index_id_fkey FOREIGN KEY (economic_index_id) REFERENCES economic_indexes(id) ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE indicators (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  code varchar(20) NOT NULL,
  name varchar(150) NOT NULL,
  indicator_group indicator_group NOT NULL,
  formula text NOT NULL,
  unit indicator_unit NOT NULL,
  applies_to analysis_asset_type NOT NULL,
  CONSTRAINT indicators_pkey PRIMARY KEY (id),
  CONSTRAINT indicators_code_key UNIQUE (code)
);

CREATE TABLE operations (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  portfolio_id uuid NOT NULL,
  asset_id uuid NOT NULL,
  broker_id uuid NOT NULL,
  import_batch_id uuid,
  type operation_type NOT NULL,
  trade_date date NOT NULL,
  quantity numeric(20,8) NOT NULL,
  unit_price numeric(20,8) NOT NULL,
  fees numeric(18,2) NOT NULL,
  sequence bigserial NOT NULL,
  CONSTRAINT operations_pkey PRIMARY KEY (id),
  CONSTRAINT operations_sequence_key UNIQUE (sequence),
  CONSTRAINT operations_asset_id_fkey FOREIGN KEY (asset_id) REFERENCES assets(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT operations_broker_id_fkey FOREIGN KEY (broker_id) REFERENCES brokers(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT operations_import_batch_id_fkey FOREIGN KEY (import_batch_id) REFERENCES import_batches(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT operations_portfolio_id_fkey FOREIGN KEY (portfolio_id) REFERENCES portfolios(id) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT operations_fees_check CHECK (fees >= 0),
  CONSTRAINT operations_quantity_check CHECK (quantity > 0),
  CONSTRAINT operations_unit_price_check CHECK (unit_price > 0)
);

CREATE TABLE portfolio_goals (
  portfolio_id uuid NOT NULL,
  type goal_type NOT NULL,
  target_amount numeric(18,2) NOT NULL,
  target_month date,
  created_at timestamptz(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
  CONSTRAINT portfolio_goals_pkey PRIMARY KEY (portfolio_id, type),
  CONSTRAINT portfolio_goals_portfolio_id_fkey FOREIGN KEY (portfolio_id) REFERENCES portfolios(id) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT portfolio_goals_target_amount_check CHECK (target_amount > 0),
  CONSTRAINT portfolio_goals_target_month_check CHECK ((target_month IS NULL) OR ((target_month = (date_trunc('month', target_month))::date) AND (target_month >= (date_trunc('month', (created_at AT TIME ZONE 'America/Sao_Paulo')))::date)))
);

CREATE TABLE price_alerts (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  asset_id uuid NOT NULL,
  target_price numeric(20,8) NOT NULL,
  direction price_direction NOT NULL,
  created_at timestamptz(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
  triggered_at timestamptz(3),
  triggered_quote_date date,
  CONSTRAINT price_alerts_pkey PRIMARY KEY (id),
  CONSTRAINT price_alerts_asset_id_fkey FOREIGN KEY (asset_id) REFERENCES assets(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT price_alerts_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT price_alerts_target_price_check CHECK (target_price > 0),
  CONSTRAINT price_alerts_trigger_check CHECK ((triggered_at IS NULL) = (triggered_quote_date IS NULL))
);

CREATE TABLE quotes (
  asset_id uuid NOT NULL,
  quote_date date NOT NULL,
  open numeric(20,8) NOT NULL,
  high numeric(20,8) NOT NULL,
  low numeric(20,8) NOT NULL,
  close numeric(20,8) NOT NULL,
  volume numeric(18,2) NOT NULL,
  trades_count integer NOT NULL,
  CONSTRAINT quotes_pkey PRIMARY KEY (asset_id, quote_date),
  CONSTRAINT quotes_asset_id_fkey FOREIGN KEY (asset_id) REFERENCES assets(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT quotes_prices_positive_check CHECK ((open > 0) AND (high > 0) AND (low > 0) AND (close > 0)),
  CONSTRAINT quotes_range_check CHECK ((low <= high) AND ((open >= low) AND (open <= high)) AND ((close >= low) AND (close <= high))),
  CONSTRAINT quotes_volume_check CHECK ((volume >= 0) AND (trades_count >= 0))
);

CREATE TABLE received_income (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  income_distribution_id uuid NOT NULL,
  portfolio_id uuid NOT NULL,
  broker_id uuid NOT NULL,
  base_quantity integer NOT NULL,
  gross_amount numeric(18,2) NOT NULL,
  withheld_tax numeric(18,2) NOT NULL,
  received_at date NOT NULL,
  CONSTRAINT received_income_pkey PRIMARY KEY (id),
  CONSTRAINT received_income_portfolio_distribution_broker_key UNIQUE (portfolio_id, income_distribution_id, broker_id),
  CONSTRAINT received_income_broker_id_fkey FOREIGN KEY (broker_id) REFERENCES brokers(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT received_income_income_distribution_id_fkey FOREIGN KEY (income_distribution_id) REFERENCES income_distributions(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT received_income_portfolio_id_fkey FOREIGN KEY (portfolio_id) REFERENCES portfolios(id) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT received_income_values_check CHECK ((base_quantity > 0) AND (gross_amount >= 0) AND (withheld_tax >= 0) AND (withheld_tax <= gross_amount))
);

CREATE TABLE saved_screens (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  sort_indicator_id uuid,
  name varchar(150) NOT NULL,
  asset_type analysis_asset_type NOT NULL,
  sort_direction sort_direction NOT NULL,
  CONSTRAINT saved_screens_pkey PRIMARY KEY (id),
  CONSTRAINT saved_screens_user_id_name_key UNIQUE (user_id, name),
  CONSTRAINT saved_screens_sort_indicator_id_fkey FOREIGN KEY (sort_indicator_id) REFERENCES indicators(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT saved_screens_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE TABLE screen_criteria (
  saved_screen_id uuid NOT NULL,
  indicator_id uuid NOT NULL,
  min_value numeric(20,8),
  max_value numeric(20,8),
  CONSTRAINT screen_criteria_pkey PRIMARY KEY (saved_screen_id, indicator_id),
  CONSTRAINT screen_criteria_indicator_id_fkey FOREIGN KEY (indicator_id) REFERENCES indicators(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT screen_criteria_saved_screen_id_fkey FOREIGN KEY (saved_screen_id) REFERENCES saved_screens(id) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT screen_criteria_bounds_check CHECK (((min_value IS NOT NULL) OR (max_value IS NOT NULL)) AND ((min_value IS NULL) OR (max_value IS NULL) OR (min_value <= max_value)))
);

CREATE TABLE statement_lines (
  financial_statement_id uuid NOT NULL,
  scope statement_scope NOT NULL,
  account_code varchar(30) NOT NULL,
  account_description varchar(255) NOT NULL,
  value numeric(18,2) NOT NULL,
  CONSTRAINT statement_lines_pkey PRIMARY KEY (financial_statement_id, scope, account_code),
  CONSTRAINT statement_lines_financial_statement_id_fkey FOREIGN KEY (financial_statement_id) REFERENCES financial_statements(id) ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE TABLE target_allocations (
  portfolio_id uuid NOT NULL,
  asset_class asset_type NOT NULL,
  target_percent numeric(10,8) NOT NULL,
  CONSTRAINT target_allocations_pkey PRIMARY KEY (portfolio_id, asset_class),
  CONSTRAINT target_allocations_portfolio_id_fkey FOREIGN KEY (portfolio_id) REFERENCES portfolios(id) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT target_allocations_percent_check CHECK ((target_percent >= 0) AND (target_percent <= 1))
);

CREATE TABLE tax_categories (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  code tax_category_code NOT NULL,
  name varchar(150) NOT NULL,
  revenue_code varchar(10) NOT NULL,
  CONSTRAINT tax_categories_pkey PRIMARY KEY (id),
  CONSTRAINT tax_categories_code_key UNIQUE (code)
);

CREATE TABLE tax_assessments (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  darf_id uuid,
  tax_category_id uuid NOT NULL,
  reference_month date NOT NULL,
  total_sales numeric(18,2) NOT NULL,
  net_result numeric(18,2) NOT NULL,
  loss_offset numeric(18,2) NOT NULL,
  closed_at timestamptz(3) NOT NULL,
  CONSTRAINT tax_assessments_pkey PRIMARY KEY (id),
  CONSTRAINT tax_assessments_user_month_category_key UNIQUE (user_id, reference_month, tax_category_id),
  CONSTRAINT tax_assessments_darf_id_fkey FOREIGN KEY (darf_id) REFERENCES darfs(id) ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT tax_assessments_tax_category_id_fkey FOREIGN KEY (tax_category_id) REFERENCES tax_categories(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT tax_assessments_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT tax_assessments_month_check CHECK (reference_month = (date_trunc('month', reference_month))::date),
  CONSTRAINT tax_assessments_values_check CHECK ((total_sales >= 0) AND (loss_offset >= 0))
);

CREATE TABLE tax_rules (
  tax_category_id uuid NOT NULL,
  effective_from date NOT NULL,
  rate numeric(10,8) NOT NULL,
  sales_exemption_limit numeric(18,2),
  CONSTRAINT tax_rules_pkey PRIMARY KEY (tax_category_id, effective_from),
  CONSTRAINT tax_rules_tax_category_id_fkey FOREIGN KEY (tax_category_id) REFERENCES tax_categories(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT tax_rules_exemption_check CHECK ((sales_exemption_limit IS NULL) OR (sales_exemption_limit > 0)),
  CONSTRAINT tax_rules_rate_check CHECK ((rate >= 0) AND (rate <= 1))
);

CREATE TABLE watchlist_items (
  user_id uuid NOT NULL,
  asset_id uuid NOT NULL,
  added_at timestamptz(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
  CONSTRAINT watchlist_items_pkey PRIMARY KEY (user_id, asset_id),
  CONSTRAINT watchlist_items_asset_id_fkey FOREIGN KEY (asset_id) REFERENCES assets(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT watchlist_items_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE INDEX assets_issuer_id_idx ON assets (issuer_id);
CREATE INDEX corporate_filings_issuer_id_reference_date_idx ON corporate_filings (issuer_id, reference_date);
CREATE INDEX income_distributions_asset_id_record_date_idx ON income_distributions (asset_id, record_date);
CREATE INDEX issuers_sector_id_idx ON issuers (sector_id);
CREATE INDEX operations_asset_id_idx ON operations (asset_id);
CREATE INDEX operations_timeline_idx ON operations (portfolio_id, asset_id, trade_date, sequence);
CREATE INDEX price_alerts_asset_id_idx ON price_alerts (asset_id);
CREATE INDEX price_alerts_user_id_idx ON price_alerts (user_id);
CREATE INDEX quotes_quote_date_idx ON quotes (quote_date);
CREATE INDEX screen_criteria_indicator_id_idx ON screen_criteria (indicator_id);
CREATE INDEX tax_assessments_darf_id_idx ON tax_assessments (darf_id);

-- ============================================================ Inserção dos dados

INSERT INTO sectors (id, parent_id, name) VALUES
('00000000-0000-0000-0000-000000000301', NULL, 'Petróleo, Gás e Biocombustíveis'),
('00000000-0000-0000-0000-000000000302', '00000000-0000-0000-0000-000000000301', 'Petróleo, Gás e Biocombustíveis'),
('00000000-0000-0000-0000-000000000303', '00000000-0000-0000-0000-000000000302', 'Exploração, Refino e Distribuição'),
('00000000-0000-0000-0000-000000000304', NULL, 'Materiais Básicos'),
('00000000-0000-0000-0000-000000000305', '00000000-0000-0000-0000-000000000304', 'Mineração'),
('00000000-0000-0000-0000-000000000306', '00000000-0000-0000-0000-000000000305', 'Minerais Metálicos'),
('00000000-0000-0000-0000-000000000307', NULL, 'Financeiro'),
('00000000-0000-0000-0000-000000000308', '00000000-0000-0000-0000-000000000307', 'Intermediários Financeiros'),
('00000000-0000-0000-0000-000000000309', '00000000-0000-0000-0000-000000000308', 'Bancos'),
('00000000-0000-0000-0000-000000000310', '00000000-0000-0000-0000-000000000307', 'Holdings Diversificadas'),
('00000000-0000-0000-0000-000000000311', '00000000-0000-0000-0000-000000000310', 'Holdings Diversificadas'),
('00000000-0000-0000-0000-000000000312', NULL, 'Bens Industriais'),
('00000000-0000-0000-0000-000000000313', '00000000-0000-0000-0000-000000000312', 'Máquinas e Equipamentos'),
('00000000-0000-0000-0000-000000000314', '00000000-0000-0000-0000-000000000313', 'Motores, Compressores e Outros'),
('00000000-0000-0000-0000-000000000315', NULL, 'Consumo não Cíclico'),
('00000000-0000-0000-0000-000000000316', '00000000-0000-0000-0000-000000000315', 'Bebidas'),
('00000000-0000-0000-0000-000000000317', '00000000-0000-0000-0000-000000000316', 'Cervejas e Refrigerantes'),
('00000000-0000-0000-0000-000000000318', '00000000-0000-0000-0000-000000000304', 'Madeira e Papel'),
('00000000-0000-0000-0000-000000000319', '00000000-0000-0000-0000-000000000318', 'Papel e Celulose'),
('00000000-0000-0000-0000-000000000320', '00000000-0000-0000-0000-000000000307', 'Serviços Financeiros Diversos'),
('00000000-0000-0000-0000-000000000321', '00000000-0000-0000-0000-000000000320', 'Serviços Financeiros Diversos'),
('00000000-0000-0000-0000-000000000322', NULL, 'Utilidade Pública'),
('00000000-0000-0000-0000-000000000323', '00000000-0000-0000-0000-000000000322', 'Energia Elétrica'),
('00000000-0000-0000-0000-000000000324', '00000000-0000-0000-0000-000000000323', 'Energia Elétrica'),
('00000000-0000-0000-0000-000000000325', NULL, 'Consumo Cíclico'),
('00000000-0000-0000-0000-000000000326', '00000000-0000-0000-0000-000000000325', 'Diversos'),
('00000000-0000-0000-0000-000000000327', '00000000-0000-0000-0000-000000000326', 'Aluguel de carros'),
('00000000-0000-0000-0000-000000000328', NULL, 'Comunicações'),
('00000000-0000-0000-0000-000000000329', '00000000-0000-0000-0000-000000000328', 'Telecomunicações'),
('00000000-0000-0000-0000-000000000330', '00000000-0000-0000-0000-000000000329', 'Telecomunicações'),
('00000000-0000-0000-0000-000000000331', '00000000-0000-0000-0000-000000000304', 'Siderurgia e Metalurgia'),
('00000000-0000-0000-0000-000000000332', '00000000-0000-0000-0000-000000000331', 'Siderurgia'),
('00000000-0000-0000-0000-000000000333', NULL, 'Saúde'),
('00000000-0000-0000-0000-000000000334', '00000000-0000-0000-0000-000000000333', 'Comércio e Distribuição'),
('00000000-0000-0000-0000-000000000335', '00000000-0000-0000-0000-000000000334', 'Medicamentos e Outros Produtos'),
('00000000-0000-0000-0000-000000000336', '00000000-0000-0000-0000-000000000315', 'Alimentos Processados'),
('00000000-0000-0000-0000-000000000337', '00000000-0000-0000-0000-000000000336', 'Carnes e Derivados'),
('00000000-0000-0000-0000-000000000338', NULL, 'Fundos Imobiliários'),
('00000000-0000-0000-0000-000000000339', '00000000-0000-0000-0000-000000000338', 'Híbrido'),
('00000000-0000-0000-0000-000000000340', '00000000-0000-0000-0000-000000000338', 'Logística'),
('00000000-0000-0000-0000-000000000341', '00000000-0000-0000-0000-000000000338', 'Papel'),
('00000000-0000-0000-0000-000000000342', '00000000-0000-0000-0000-000000000338', 'Shoppings'),
('00000000-0000-0000-0000-000000000343', '00000000-0000-0000-0000-000000000338', 'Varejo');

INSERT INTO issuers (id, sector_id, name, kind, cnpj, cvm_code) VALUES
('00000000-0000-0000-0000-000000000401', '00000000-0000-0000-0000-000000000303', 'PETROLEO BRASILEIRO S.A. PETROBRAS', 'COMPANY', '33000167000101', '9512'),
('00000000-0000-0000-0000-000000000402', '00000000-0000-0000-0000-000000000306', 'VALE S.A.', 'COMPANY', '33592510000154', '4170'),
('00000000-0000-0000-0000-000000000403', '00000000-0000-0000-0000-000000000309', 'ITAU UNIBANCO HOLDING S.A.', 'COMPANY', '60872504000123', '19348'),
('00000000-0000-0000-0000-000000000404', '00000000-0000-0000-0000-000000000311', 'ITAUSA S.A.', 'COMPANY', '61532644000115', '7617'),
('00000000-0000-0000-0000-000000000405', '00000000-0000-0000-0000-000000000309', 'BCO BRADESCO S.A.', 'COMPANY', '60746948000112', '906'),
('00000000-0000-0000-0000-000000000406', '00000000-0000-0000-0000-000000000314', 'WEG S.A.', 'COMPANY', '84429695000111', '5410'),
('00000000-0000-0000-0000-000000000407', '00000000-0000-0000-0000-000000000317', 'AMBEV S.A.', 'COMPANY', '07526557000100', '23264'),
('00000000-0000-0000-0000-000000000408', '00000000-0000-0000-0000-000000000319', 'KLABIN S.A.', 'COMPANY', '89637490000145', '12653'),
('00000000-0000-0000-0000-000000000409', '00000000-0000-0000-0000-000000000309', 'BCO BRASIL S.A.', 'COMPANY', '00000000000191', '1023'),
('00000000-0000-0000-0000-000000000410', '00000000-0000-0000-0000-000000000321', 'B3 S.A. - BRASIL, BOLSA, BALCÃO', 'COMPANY', '09346601000125', '21610'),
('00000000-0000-0000-0000-000000000411', '00000000-0000-0000-0000-000000000319', 'SUZANO S.A.', 'COMPANY', '16404287000155', '13986'),
('00000000-0000-0000-0000-000000000412', '00000000-0000-0000-0000-000000000324', 'AXIA ENERGIA S.A.', 'COMPANY', '00001180000126', '2437'),
('00000000-0000-0000-0000-000000000413', '00000000-0000-0000-0000-000000000327', 'LOCALIZA RENT A CAR S.A.', 'COMPANY', '16670085000155', '19739'),
('00000000-0000-0000-0000-000000000414', '00000000-0000-0000-0000-000000000324', 'ENGIE BRASIL ENERGIA S.A.', 'COMPANY', '02474103000119', '17329'),
('00000000-0000-0000-0000-000000000415', '00000000-0000-0000-0000-000000000324', 'TRANSMISSORA ALIANÇA DE ENERGIA ELÉTRICA S.A.', 'COMPANY', '07859971000130', '20257'),
('00000000-0000-0000-0000-000000000416', '00000000-0000-0000-0000-000000000309', 'BCO SANTANDER (BRASIL) S.A.', 'COMPANY', '90400888000142', '20532'),
('00000000-0000-0000-0000-000000000417', '00000000-0000-0000-0000-000000000303', 'PRIO S.A.', 'COMPANY', '10629105000168', '22187'),
('00000000-0000-0000-0000-000000000418', '00000000-0000-0000-0000-000000000330', 'TELEFÔNICA BRASIL S.A', 'COMPANY', '02558157000162', '17671'),
('00000000-0000-0000-0000-000000000419', '00000000-0000-0000-0000-000000000332', 'GERDAU S.A.', 'COMPANY', '33611500000119', '3980'),
('00000000-0000-0000-0000-000000000420', '00000000-0000-0000-0000-000000000303', 'COSAN S.A.', 'COMPANY', '50746577000115', '19836'),
('00000000-0000-0000-0000-000000000421', '00000000-0000-0000-0000-000000000335', 'RAIA DROGASIL S.A.', 'COMPANY', '61585865000151', '5258'),
('00000000-0000-0000-0000-000000000422', '00000000-0000-0000-0000-000000000341', 'MAXI RENDA FDO INV IMOB RESP LIM', 'FUND', '97521225000125', NULL),
('00000000-0000-0000-0000-000000000423', '00000000-0000-0000-0000-000000000340', 'PATRIA LOG - FDO INV IMOB - RESPONSABILIDADE LTDA.', 'FUND', '11728688000147', NULL),
('00000000-0000-0000-0000-000000000424', '00000000-0000-0000-0000-000000000342', 'XP MALLS FDO INV IMOB FII RESP LIM', 'FUND', '28757546000100', NULL),
('00000000-0000-0000-0000-000000000425', '00000000-0000-0000-0000-000000000339', 'KINEA RENDA IMOBILIÁRIA FDO INV IMOB RESP LIM', 'FUND', '12005956000165', NULL),
('00000000-0000-0000-0000-000000000426', '00000000-0000-0000-0000-000000000342', 'VINCI SHOPPING CENTERS FII RESP LIM', 'FUND', '17554274000125', NULL),
('00000000-0000-0000-0000-000000000427', '00000000-0000-0000-0000-000000000340', 'BTG PACTUAL LOGISTICA FDO INV IMOB RESP LIM', 'FUND', '11839593000109', NULL),
('00000000-0000-0000-0000-000000000428', '00000000-0000-0000-0000-000000000343', 'PATRIA RENDA URBANA - FII - RESPONSABILIDADE LTDA.', 'FUND', '29641226000153', NULL),
('00000000-0000-0000-0000-000000000429', '00000000-0000-0000-0000-000000000341', 'KINEA RENDIMENTOS IMOBILIÁRIOS FII RESP LIM', 'FUND', '16706958000132', NULL),
('00000000-0000-0000-0000-000000000430', NULL, 'ISHARES IBOVESPA FUNDO DE ÍNDICE', 'FUND', '10406511000161', NULL),
('00000000-0000-0000-0000-000000000431', NULL, 'ISHARES S&P 500 FUNDO DE ÍNDICE', 'FUND', '19909560000191', NULL),
('00000000-0000-0000-0000-000000000432', NULL, 'ISHARES BMFBOVESPA SMALL CAP FUNDO DE ÍNDICE', 'FUND', '10406600000108', NULL),
('00000000-0000-0000-0000-000000000433', NULL, 'HASHDEX NASDAQ CME CRYPTO INDEX FDO DE ÍND RP LIM', 'FUND', '38314708000190', NULL),
('00000000-0000-0000-0000-000000000434', NULL, 'IT NOW IBOVESPA FUNDO DE ÍNDICE', 'FUND', '21407758000119', NULL),
('00000000-0000-0000-0000-000000000435', NULL, 'IT NOW IDIV FUNDO DE ÍNDICE', 'FUND', '13416245000146', NULL),
('00000000-0000-0000-0000-000000000436', NULL, 'APPLE INC.', 'FOREIGN', NULL, NULL),
('00000000-0000-0000-0000-000000000437', NULL, 'MICROSOFT CORPORATION', 'FOREIGN', NULL, NULL),
('00000000-0000-0000-0000-000000000438', NULL, 'AMAZON.COM, INC', 'FOREIGN', NULL, NULL),
('00000000-0000-0000-0000-000000000439', NULL, 'ALPHABET INC.', 'FOREIGN', NULL, NULL),
('00000000-0000-0000-0000-000000000440', NULL, 'NVIDIA CORP', 'FOREIGN', NULL, NULL),
('00000000-0000-0000-0000-000000000441', NULL, 'TESLA, INC', 'FOREIGN', NULL, NULL),
('00000000-0000-0000-0000-000000000442', NULL, 'META PLATFORMS, INC.', 'FOREIGN', NULL, NULL),
('00000000-0000-0000-0000-000000000443', NULL, 'JPMORGAN CHASE & CO.', 'FOREIGN', NULL, NULL),
('00000000-0000-0000-0000-000000000444', '00000000-0000-0000-0000-000000000306', 'AURA MINERALS INC.', 'FOREIGN', NULL, NULL),
('00000000-0000-0000-0000-000000000445', '00000000-0000-0000-0000-000000000337', 'JBS N.V.', 'FOREIGN', NULL, NULL),
('00000000-0000-0000-0000-000000000446', NULL, 'EVE HOLDING, INC.', 'FOREIGN', NULL, NULL),
('00000000-0000-0000-0000-000000000447', NULL, 'ISHARES MSCI ACWI EX U.S. ETF', 'FOREIGN', NULL, NULL),
('00000000-0000-0000-0000-000000000448', NULL, 'Tesouro Nacional', 'GOVERNMENT', NULL, NULL),
('00000000-0000-0000-0000-000000000449', '00000000-0000-0000-0000-000000000339', 'OPPORTUNITY FDO INV IMOB  RESPONS LIMITADA', 'FUND', '01235622000161', NULL);

INSERT INTO assets (id, issuer_id, ticker, isin, type, share_class, is_active, bdr_program) VALUES
('00000000-0000-0000-0000-000000000501', '00000000-0000-0000-0000-000000000401', 'PETR3', 'BRPETRACNOR9', 'STOCK', 'ON', true, NULL),
('00000000-0000-0000-0000-000000000502', '00000000-0000-0000-0000-000000000401', 'PETR4', 'BRPETRACNPR6', 'STOCK', 'PN', true, NULL),
('00000000-0000-0000-0000-000000000503', '00000000-0000-0000-0000-000000000402', 'VALE3', 'BRVALEACNOR0', 'STOCK', 'ON', true, NULL),
('00000000-0000-0000-0000-000000000504', '00000000-0000-0000-0000-000000000403', 'ITUB4', 'BRITUBACNPR1', 'STOCK', 'PN', true, NULL),
('00000000-0000-0000-0000-000000000505', '00000000-0000-0000-0000-000000000404', 'ITSA4', 'BRITSAACNPR7', 'STOCK', 'PN', true, NULL),
('00000000-0000-0000-0000-000000000506', '00000000-0000-0000-0000-000000000405', 'BBDC3', 'BRBBDCACNOR1', 'STOCK', 'ON', true, NULL),
('00000000-0000-0000-0000-000000000507', '00000000-0000-0000-0000-000000000405', 'BBDC4', 'BRBBDCACNPR8', 'STOCK', 'PN', true, NULL),
('00000000-0000-0000-0000-000000000508', '00000000-0000-0000-0000-000000000406', 'WEGE3', 'BRWEGEACNOR0', 'STOCK', 'ON', true, NULL),
('00000000-0000-0000-0000-000000000509', '00000000-0000-0000-0000-000000000407', 'ABEV3', 'BRABEVACNOR1', 'STOCK', 'ON', true, NULL),
('00000000-0000-0000-0000-000000000510', '00000000-0000-0000-0000-000000000408', 'KLBN11', 'BRKLBNCDAM18', 'STOCK', 'UNIT', true, NULL),
('00000000-0000-0000-0000-000000000511', '00000000-0000-0000-0000-000000000409', 'BBAS3', 'BRBBASACNOR3', 'STOCK', 'ON', true, NULL),
('00000000-0000-0000-0000-000000000512', '00000000-0000-0000-0000-000000000410', 'B3SA3', 'BRB3SAACNOR6', 'STOCK', 'ON', true, NULL),
('00000000-0000-0000-0000-000000000513', '00000000-0000-0000-0000-000000000411', 'SUZB3', 'BRSUZBACNOR0', 'STOCK', 'ON', true, NULL),
('00000000-0000-0000-0000-000000000514', '00000000-0000-0000-0000-000000000412', 'AXIA3', 'BRAXIAACNOR0', 'STOCK', 'ON', true, NULL),
('00000000-0000-0000-0000-000000000515', '00000000-0000-0000-0000-000000000413', 'RENT3', 'BRRENTACNOR4', 'STOCK', 'ON', true, NULL),
('00000000-0000-0000-0000-000000000516', '00000000-0000-0000-0000-000000000414', 'EGIE3', 'BREGIEACNOR9', 'STOCK', 'ON', true, NULL),
('00000000-0000-0000-0000-000000000517', '00000000-0000-0000-0000-000000000415', 'TAEE11', 'BRTAEECDAM10', 'STOCK', 'UNIT', true, NULL),
('00000000-0000-0000-0000-000000000518', '00000000-0000-0000-0000-000000000416', 'SANB11', 'BRSANBCDAM13', 'STOCK', 'UNIT', true, NULL),
('00000000-0000-0000-0000-000000000519', '00000000-0000-0000-0000-000000000417', 'PRIO3', 'BRPRIOACNOR1', 'STOCK', 'ON', true, NULL),
('00000000-0000-0000-0000-000000000520', '00000000-0000-0000-0000-000000000418', 'VIVT3', 'BRVIVTACNOR0', 'STOCK', 'ON', true, NULL),
('00000000-0000-0000-0000-000000000521', '00000000-0000-0000-0000-000000000419', 'GGBR4', 'BRGGBRACNPR8', 'STOCK', 'PN', true, NULL),
('00000000-0000-0000-0000-000000000522', '00000000-0000-0000-0000-000000000420', 'CSAN3', 'BRCSANACNOR6', 'STOCK', 'ON', true, NULL),
('00000000-0000-0000-0000-000000000523', '00000000-0000-0000-0000-000000000421', 'RADL3', 'BRRADLACNOR0', 'STOCK', 'ON', true, NULL),
('00000000-0000-0000-0000-000000000524', '00000000-0000-0000-0000-000000000422', 'MXRF11', 'BRMXRFCTF008', 'FII', NULL, true, NULL),
('00000000-0000-0000-0000-000000000525', '00000000-0000-0000-0000-000000000423', 'HGLG11', 'BRHGLGCTF004', 'FII', NULL, true, NULL),
('00000000-0000-0000-0000-000000000526', '00000000-0000-0000-0000-000000000424', 'XPML11', 'BRXPMLCTF000', 'FII', NULL, true, NULL),
('00000000-0000-0000-0000-000000000527', '00000000-0000-0000-0000-000000000425', 'KNRI11', 'BRKNRICTF007', 'FII', NULL, true, NULL),
('00000000-0000-0000-0000-000000000528', '00000000-0000-0000-0000-000000000426', 'VISC11', 'BRVISCCTF005', 'FII', NULL, true, NULL),
('00000000-0000-0000-0000-000000000529', '00000000-0000-0000-0000-000000000427', 'BTLG11', 'BRBTLGCTF000', 'FII', NULL, true, NULL),
('00000000-0000-0000-0000-000000000530', '00000000-0000-0000-0000-000000000428', 'HGRU11', 'BRHGRUCTF002', 'FII', NULL, true, NULL),
('00000000-0000-0000-0000-000000000531', '00000000-0000-0000-0000-000000000429', 'KNCR11', 'BRKNCRCTF000', 'FII', NULL, true, NULL),
('00000000-0000-0000-0000-000000000532', '00000000-0000-0000-0000-000000000430', 'BOVA11', 'BRBOVACTF003', 'ETF', NULL, true, NULL),
('00000000-0000-0000-0000-000000000533', '00000000-0000-0000-0000-000000000431', 'IVVB11', 'BRIVVBCTF001', 'ETF', NULL, true, NULL),
('00000000-0000-0000-0000-000000000534', '00000000-0000-0000-0000-000000000432', 'SMAL11', 'BRSMALCTF002', 'ETF', NULL, true, NULL),
('00000000-0000-0000-0000-000000000535', '00000000-0000-0000-0000-000000000433', 'HASH11', 'BRHASHCTF018', 'ETF', NULL, true, NULL),
('00000000-0000-0000-0000-000000000536', '00000000-0000-0000-0000-000000000434', 'BOVV11', 'BRBOVVCTF009', 'ETF', NULL, true, NULL),
('00000000-0000-0000-0000-000000000537', '00000000-0000-0000-0000-000000000435', 'DIVO11', 'BRDIVOCTF002', 'ETF', NULL, true, NULL),
('00000000-0000-0000-0000-000000000538', '00000000-0000-0000-0000-000000000436', 'AAPL34', 'BRAAPLBDR004', 'BDR', NULL, true, 'DRN'),
('00000000-0000-0000-0000-000000000539', '00000000-0000-0000-0000-000000000437', 'MSFT34', 'BRMSFTBDR005', 'BDR', NULL, true, 'DRN'),
('00000000-0000-0000-0000-000000000540', '00000000-0000-0000-0000-000000000438', 'AMZO34', 'BRAMZOBDR002', 'BDR', NULL, true, 'DRN'),
('00000000-0000-0000-0000-000000000541', '00000000-0000-0000-0000-000000000439', 'GOGL34', 'BRGOGLBDR001', 'BDR', NULL, true, 'DRN'),
('00000000-0000-0000-0000-000000000542', '00000000-0000-0000-0000-000000000440', 'NVDC34', 'BRNVDCBDR008', 'BDR', NULL, true, 'DRN'),
('00000000-0000-0000-0000-000000000543', '00000000-0000-0000-0000-000000000441', 'TSLA34', 'BRTSLABDR008', 'BDR', NULL, true, 'DRN'),
('00000000-0000-0000-0000-000000000544', '00000000-0000-0000-0000-000000000442', 'M1TA34', 'BRM1TABDR009', 'BDR', NULL, true, 'DRN'),
('00000000-0000-0000-0000-000000000545', '00000000-0000-0000-0000-000000000443', 'JPMC34', 'BRJPMCBDR009', 'BDR', NULL, true, 'DRN'),
('00000000-0000-0000-0000-000000000546', '00000000-0000-0000-0000-000000000444', 'AURA33', 'BRAURABDR001', 'BDR', NULL, true, 'DR3'),
('00000000-0000-0000-0000-000000000547', '00000000-0000-0000-0000-000000000445', 'JBSS32', 'BRJBSSBDR002', 'BDR', NULL, true, 'DR2'),
('00000000-0000-0000-0000-000000000548', '00000000-0000-0000-0000-000000000446', 'EVEB31', 'BREVEBBDR007', 'BDR', NULL, true, 'DR1'),
('00000000-0000-0000-0000-000000000549', '00000000-0000-0000-0000-000000000447', 'ACWX39', 'BRACWXBDR001', 'BDR', NULL, true, 'DRE'),
('00000000-0000-0000-0000-000000000550', '00000000-0000-0000-0000-000000000412', 'ELET3', 'BRELETACNOR6', 'STOCK', 'ON', false, NULL),
('00000000-0000-0000-0000-000000000551', '00000000-0000-0000-0000-000000000448', NULL, NULL, 'FIXED_INCOME', NULL, true, NULL),
('00000000-0000-0000-0000-000000000552', '00000000-0000-0000-0000-000000000448', NULL, NULL, 'FIXED_INCOME', NULL, true, NULL),
('00000000-0000-0000-0000-000000000553', '00000000-0000-0000-0000-000000000448', NULL, NULL, 'FIXED_INCOME', NULL, true, NULL),
('00000000-0000-0000-0000-000000000554', '00000000-0000-0000-0000-000000000448', NULL, NULL, 'FIXED_INCOME', NULL, true, NULL),
('00000000-0000-0000-0000-000000000555', '00000000-0000-0000-0000-000000000448', NULL, NULL, 'FIXED_INCOME', NULL, true, NULL),
('00000000-0000-0000-0000-000000000556', '00000000-0000-0000-0000-000000000448', NULL, NULL, 'FIXED_INCOME', NULL, true, NULL),
('00000000-0000-0000-0000-000000000557', '00000000-0000-0000-0000-000000000448', NULL, NULL, 'FIXED_INCOME', NULL, true, NULL),
('00000000-0000-0000-0000-000000000558', '00000000-0000-0000-0000-000000000448', NULL, NULL, 'FIXED_INCOME', NULL, true, NULL),
('00000000-0000-0000-0000-000000000559', '00000000-0000-0000-0000-000000000448', NULL, NULL, 'FIXED_INCOME', NULL, true, NULL),
('00000000-0000-0000-0000-000000000560', '00000000-0000-0000-0000-000000000448', NULL, NULL, 'FIXED_INCOME', NULL, true, NULL),
('00000000-0000-0000-0000-000000000561', NULL, 'BTC', NULL, 'CRYPTO', NULL, true, NULL),
('00000000-0000-0000-0000-000000000562', NULL, 'ETH', NULL, 'CRYPTO', NULL, true, NULL),
('00000000-0000-0000-0000-000000000563', NULL, 'SOL', NULL, 'CRYPTO', NULL, true, NULL),
('00000000-0000-0000-0000-000000000564', NULL, 'XRP', NULL, 'CRYPTO', NULL, true, NULL),
('00000000-0000-0000-0000-000000000565', NULL, 'ADA', NULL, 'CRYPTO', NULL, true, NULL),
('00000000-0000-0000-0000-000000000566', NULL, 'LTC', NULL, 'CRYPTO', NULL, true, NULL),
('00000000-0000-0000-0000-000000000567', NULL, 'DOGE', NULL, 'CRYPTO', NULL, true, NULL),
('00000000-0000-0000-0000-000000000568', NULL, 'LINK', NULL, 'CRYPTO', NULL, true, NULL),
('00000000-0000-0000-0000-000000000569', NULL, 'DOT', NULL, 'CRYPTO', NULL, true, NULL),
('00000000-0000-0000-0000-000000000570', NULL, 'AVAX', NULL, 'CRYPTO', NULL, true, NULL),
('00000000-0000-0000-0000-000000000571', NULL, 'USDT', NULL, 'CRYPTO', NULL, true, NULL),
('00000000-0000-0000-0000-000000000572', NULL, 'BCH', NULL, 'CRYPTO', NULL, true, NULL);

INSERT INTO brokers (id, name, cnpj) VALUES
('00000000-0000-0000-0000-000000000101', 'XP Investimentos', '02332886000104'),
('00000000-0000-0000-0000-000000000102', 'Rico', NULL),
('00000000-0000-0000-0000-000000000103', 'NuInvest', '62169875000179'),
('00000000-0000-0000-0000-000000000104', 'BTG Pactual', '43815158000122'),
('00000000-0000-0000-0000-000000000105', 'Itaú Corretora', '61194353000164'),
('00000000-0000-0000-0000-000000000106', 'Genial Investimentos', '27652684000162'),
('00000000-0000-0000-0000-000000000107', 'Ágora Investimentos', '74014747000135'),
('00000000-0000-0000-0000-000000000108', 'Inter DTVM', '18945670000146'),
('00000000-0000-0000-0000-000000000109', 'Santander Corretora', '29162769000198'),
('00000000-0000-0000-0000-000000000110', 'Mercado Bitcoin', NULL),
('00000000-0000-0000-0000-000000000111', 'Foxbit', NULL);

INSERT INTO corporate_events (id, asset_id, type, ex_date, ratio_from, ratio_to, bonus_unit_cost, source) VALUES
('00000000-0000-0000-0000-000000002201', '00000000-0000-0000-0000-000000000501', 'SPLIT', '2008-04-28', 1, 2, NULL, 'B3'),
('00000000-0000-0000-0000-000000002202', '00000000-0000-0000-0000-000000000502', 'SPLIT', '2008-04-28', 1, 2, NULL, 'B3'),
('00000000-0000-0000-0000-000000002203', '00000000-0000-0000-0000-000000000511', 'SPLIT', '2024-04-16', 1, 2, NULL, 'B3'),
('00000000-0000-0000-0000-000000002204', '00000000-0000-0000-0000-000000000525', 'SPLIT', '2018-04-18', 1, 10, NULL, 'B3'),
('00000000-0000-0000-0000-000000002205', '00000000-0000-0000-0000-000000000510', 'SPLIT', '2014-03-25', 1, 5, NULL, 'B3'),
('00000000-0000-0000-0000-000000002206', '00000000-0000-0000-0000-000000000511', 'REVERSE_SPLIT', '2004-01-26', 1000, 1, NULL, 'B3'),
('00000000-0000-0000-0000-000000002207', '00000000-0000-0000-0000-000000000504', 'REVERSE_SPLIT', '2011-11-01', 100, 1, NULL, 'B3'),
('00000000-0000-0000-0000-000000002208', '00000000-0000-0000-0000-000000000506', 'BONUS', '2022-04-19', 100, 110, 4.12816527, 'B3'),
('00000000-0000-0000-0000-000000002209', '00000000-0000-0000-0000-000000000507', 'BONUS', '2022-04-19', 100, 110, 4.12816527, 'B3'),
('00000000-0000-0000-0000-000000002210', '00000000-0000-0000-0000-000000000505', 'BONUS', '2025-12-19', 100, 102, 11.37003397, 'B3'),
('00000000-0000-0000-0000-000000002211', '00000000-0000-0000-0000-000000000504', 'BONUS', '2025-12-26', 100, 103, 40, 'B3');

INSERT INTO corporate_filings (id, issuer_id, category, subject, reference_date, delivered_at, document_url, cvm_protocol) VALUES
('00000000-0000-0000-0000-000000002101', '00000000-0000-0000-0000-000000000401', 'Fato Relevante', 'Relatório de Produção e Vendas 3T26', '2026-10-28', '2026-10-28 00:00:00-03', 'https://www.rad.cvm.gov.br/ENET/frmDownloadDocumento.aspx?Tela=ext&descTipo=IPE&CodigoInstituicao=1&numProtocolo=1581329&numSequencia=1106035&numVersao=1', '009512IPE281020260169680874-88'),
('00000000-0000-0000-0000-000000002102', '00000000-0000-0000-0000-000000000401', 'Aviso aos Acionistas', 'Orientações para investidores não residentes, relativas ao pagamento de dividendos referente ao 2T26', '2026-09-29', '2026-09-29 00:00:00-03', 'https://www.rad.cvm.gov.br/ENET/frmDownloadDocumento.aspx?Tela=ext&descTipo=IPE&CodigoInstituicao=1&numProtocolo=1572673&numSequencia=1097379&numVersao=1', '009512IPE290920260146059208-14'),
('00000000-0000-0000-0000-000000002103', '00000000-0000-0000-0000-000000000402', 'Fato Relevante', 'Atualização de projeções', '2026-07-30', '2026-08-06 00:00:00-03', 'https://www.rad.cvm.gov.br/ENET/frmDownloadDocumento.aspx?Tela=ext&descTipo=IPE&CodigoInstituicao=1&numProtocolo=1553067&numSequencia=1077773&numVersao=2', '004170IPE300720260273417956-22'),
('00000000-0000-0000-0000-000000002104', '00000000-0000-0000-0000-000000000402', 'Aviso aos Acionistas', 'Vale informa data prevista para a Assembleia Geral Ordinária', '2026-04-30', '2026-01-13 00:00:00-03', 'https://www.rad.cvm.gov.br/ENET/frmDownloadDocumento.aspx?Tela=ext&descTipo=IPE&CodigoInstituicao=1&numProtocolo=1466917&numSequencia=991623&numVersao=1', '004170IPE300420260196468480-42'),
('00000000-0000-0000-0000-000000002105', '00000000-0000-0000-0000-000000000403', 'Fato Relevante', 'Projeções 2026', '2026-11-03', '2026-11-03 00:00:00-03', 'https://www.rad.cvm.gov.br/ENET/frmDownloadDocumento.aspx?Tela=ext&descTipo=IPE&CodigoInstituicao=1&numProtocolo=1583271&numSequencia=1107977&numVersao=1', '019348IPE031120260180348755-03'),
('00000000-0000-0000-0000-000000002106', '00000000-0000-0000-0000-000000000403', 'Aviso aos Acionistas', 'Data de Pagamento de Juros sobre o Capital Próprio', '2026-08-04', '2026-08-04 00:00:00-03', 'https://www.rad.cvm.gov.br/ENET/frmDownloadDocumento.aspx?Tela=ext&descTipo=IPE&CodigoInstituicao=1&numProtocolo=1552011&numSequencia=1076717&numVersao=1', '019348IPE040820260147969922-42'),
('00000000-0000-0000-0000-000000002107', '00000000-0000-0000-0000-000000000404', 'Fato Relevante', 'Pagamento de juros sobre capital próprio', '2026-08-10', '2026-08-10 00:00:00-03', 'https://www.rad.cvm.gov.br/ENET/frmDownloadDocumento.aspx?Tela=ext&descTipo=IPE&CodigoInstituicao=1&numProtocolo=1555260&numSequencia=1079966&numVersao=1', '007617IPE100820260130671439-81'),
('00000000-0000-0000-0000-000000002108', '00000000-0000-0000-0000-000000000404', 'Aviso aos Acionistas', 'Pagamento das frações de ações decorrentes de bonificação', '2026-02-13', '2026-02-13 00:00:00-03', 'https://www.rad.cvm.gov.br/ENET/frmDownloadDocumento.aspx?Tela=ext&descTipo=IPE&CodigoInstituicao=1&numProtocolo=1477730&numSequencia=1002436&numVersao=1', '007617IPE130220260193958382-47'),
('00000000-0000-0000-0000-000000002109', '00000000-0000-0000-0000-000000000405', 'Fato Relevante', 'Renovação do Programa de Recompra de Ações de própria emissão', '2026-10-22', '2026-10-22 00:00:00-03', 'https://www.rad.cvm.gov.br/ENET/frmDownloadDocumento.aspx?Tela=ext&descTipo=IPE&CodigoInstituicao=1&numProtocolo=1579530&numSequencia=1104236&numVersao=1', '000906IPE221020260175522911-66'),
('00000000-0000-0000-0000-000000002110', '00000000-0000-0000-0000-000000000405', 'Aviso aos Acionistas', 'Homologação do Aumento de Capital pelo Conselho de Administração', '2026-10-02', '2026-10-02 00:00:00-03', 'https://www.rad.cvm.gov.br/ENET/frmDownloadDocumento.aspx?Tela=ext&descTipo=IPE&CodigoInstituicao=1&numProtocolo=1573905&numSequencia=1098611&numVersao=1', '000906IPE021020260118869128-08'),
('00000000-0000-0000-0000-000000002111', '00000000-0000-0000-0000-000000000406', 'Aviso aos Acionistas', 'Dividendos/Juros sobre Capital Próprio', '2026-09-15', '2026-09-15 00:00:00-03', 'https://www.rad.cvm.gov.br/ENET/frmDownloadDocumento.aspx?Tela=ext&descTipo=IPE&CodigoInstituicao=1&numProtocolo=1568334&numSequencia=1093040&numVersao=1', '005410IPE150920260191435372-23'),
('00000000-0000-0000-0000-000000002112', '00000000-0000-0000-0000-000000000409', 'Fato Relevante', 'JCP antecipação 3T26', '2026-08-19', '2026-08-19 00:00:00-03', 'https://www.rad.cvm.gov.br/ENET/frmDownloadDocumento.aspx?Tela=ext&descTipo=IPE&CodigoInstituicao=1&numProtocolo=1559643&numSequencia=1084349&numVersao=1', '001023IPE190820260184500254-29'),
('00000000-0000-0000-0000-000000002113', '00000000-0000-0000-0000-000000000410', 'Fato Relevante', 'Eleição do Diretor-Presidente da B3', '2026-05-19', '2026-05-19 00:00:00-03', 'https://www.rad.cvm.gov.br/ENET/frmDownloadDocumento.aspx?Tela=ext&descTipo=IPE&CodigoInstituicao=1&numProtocolo=1524111&numSequencia=1048817&numVersao=1', '021610IPE190520260130787241-54'),
('00000000-0000-0000-0000-000000002114', '00000000-0000-0000-0000-000000000410', 'Aviso aos Acionistas', 'Dividendos/Juros sobre Capital Próprio', '2026-09-22', '2026-09-22 00:00:00-03', 'https://www.rad.cvm.gov.br/ENET/frmDownloadDocumento.aspx?Tela=ext&descTipo=IPE&CodigoInstituicao=1&numProtocolo=1570486&numSequencia=1095192&numVersao=1', '021610IPE220920260177369644-48');

INSERT INTO crypto_assets (asset_id, name) VALUES
('00000000-0000-0000-0000-000000000561', 'Bitcoin'),
('00000000-0000-0000-0000-000000000562', 'Ethereum'),
('00000000-0000-0000-0000-000000000563', 'Solana'),
('00000000-0000-0000-0000-000000000564', 'XRP'),
('00000000-0000-0000-0000-000000000565', 'Cardano'),
('00000000-0000-0000-0000-000000000566', 'Litecoin'),
('00000000-0000-0000-0000-000000000567', 'Dogecoin'),
('00000000-0000-0000-0000-000000000568', 'Chainlink'),
('00000000-0000-0000-0000-000000000569', 'Polkadot'),
('00000000-0000-0000-0000-000000000570', 'Avalanche'),
('00000000-0000-0000-0000-000000000571', 'Tether'),
('00000000-0000-0000-0000-000000000572', 'Bitcoin Cash');

INSERT INTO crypto_prices (asset_id, price_date, reference_price) VALUES
('00000000-0000-0000-0000-000000000561', '2026-04-02', 346388),
('00000000-0000-0000-0000-000000000561', '2026-07-29', 328452),
('00000000-0000-0000-0000-000000000561', '2026-09-01', 399998),
('00000000-0000-0000-0000-000000000561', '2026-11-03', 427004),
('00000000-0000-0000-0000-000000000561', '2026-11-04', 439570),
('00000000-0000-0000-0000-000000000561', '2026-11-05', 421237),
('00000000-0000-0000-0000-000000000561', '2026-11-06', 420533),
('00000000-0000-0000-0000-000000000561', '2026-11-07', 426513),
('00000000-0000-0000-0000-000000000561', '2026-11-08', 419347),
('00000000-0000-0000-0000-000000000561', '2026-11-09', 416229),
('00000000-0000-0000-0000-000000000561', '2026-11-10', 410987),
('00000000-0000-0000-0000-000000000561', '2026-11-11', 414919),
('00000000-0000-0000-0000-000000000561', '2026-11-12', 405388),
('00000000-0000-0000-0000-000000000562', '2026-05-15', 11281.8),
('00000000-0000-0000-0000-000000000562', '2026-10-20', 12343.3),
('00000000-0000-0000-0000-000000000562', '2026-11-03', 12556),
('00000000-0000-0000-0000-000000000562', '2026-11-04', 13228.1),
('00000000-0000-0000-0000-000000000562', '2026-11-05', 12380.4),
('00000000-0000-0000-0000-000000000562', '2026-11-06', 12386.1),
('00000000-0000-0000-0000-000000000562', '2026-11-07', 12583.4),
('00000000-0000-0000-0000-000000000562', '2026-11-08', 11902.9),
('00000000-0000-0000-0000-000000000562', '2026-11-09', 11808.6),
('00000000-0000-0000-0000-000000000562', '2026-11-10', 11431.3),
('00000000-0000-0000-0000-000000000562', '2026-11-11', 11523.1),
('00000000-0000-0000-0000-000000000562', '2026-11-12', 11455.4);

INSERT INTO users (id, name, email, password_hash, created_at) VALUES
('00000000-0000-0000-0000-000000001001', 'Conta de Demonstração', 'demo@carteirab3.dev', '$argon2id$v=19$m=19456,p=1,t=2$bkCOqkD4dy5ZYfyBeledrw$PENbUhTIZsmrJrf7hZ/+7WH4efEYbBJe8FI/tj3rBls', '2025-02-01 09:00:00-03'),
('00000000-0000-0000-0000-000000001002', 'Bruno Almeida', 'bruno.almeida@example.com', '$argon2id$v=19$m=19456,p=1,t=2$WeUIopoMBT8SdnzA34gZBQ$kKqPKQkxq8H/W1eMqk3QGxpt8UHBcj7cyVjr+Z60Kdk', '2025-12-15 18:20:00-03'),
('00000000-0000-0000-0000-000000001003', 'Carla Souza', 'carla.souza@example.com', '$argon2id$v=19$m=19456,p=1,t=2$+essLD3zbVSA/o7JLAnS4w$BLf2+kVvT21BIAXptxzrAkB760oT9oAUJz0QLRCZUp4', '2025-11-28 10:05:00-03'),
('00000000-0000-0000-0000-000000001004', 'Diego Ferreira', 'diego.ferreira@example.com', '$argon2id$v=19$m=19456,p=1,t=2$dQH6TfCAc75/0ZH3JqLvBw$ol7kkHhgc2wWM5OsQe3R+Qo3mNQvuKpjfZ2MCkXHiI0', '2026-01-18 21:40:00-03'),
('00000000-0000-0000-0000-000000001005', 'Eduarda Lima', 'eduarda.lima@example.com', '$argon2id$v=19$m=19456,p=1,t=2$aGqqWWdMSYKA/qoFmxK6+Q$dGJdjOZlE8uHfJhuIQgN3V//2OJrFVOBAcQoS3gHY+s', '2026-01-30 08:15:00-03'),
('00000000-0000-0000-0000-000000001006', 'Felipe Rocha', 'felipe.rocha@example.com', '$argon2id$v=19$m=19456,p=1,t=2$RbR11Bk4EQnKjK4kg0HYpA$gAtAyE+/5NbLWKd990XoweRGEhP7rBLB+Iojf6raMMg', '2025-12-30 14:00:00-03'),
('00000000-0000-0000-0000-000000001007', 'Gabriela Martins', 'gabriela.martins@example.com', '$argon2id$v=19$m=19456,p=1,t=2$tYP11tWNbnYEks46fiV7eQ$eNi4PT9rC3zGwU44cD4FuUyHzvzf6JMrHLzw4CL5Db0', '2026-09-14 19:30:00-03'),
('00000000-0000-0000-0000-000000001008', 'Henrique Costa', 'henrique.costa@example.com', '$argon2id$v=19$m=19456,p=1,t=2$DRfttg6VjI1rQE0jOHYtzA$Lsa0PgKvfXcbM2ye4DS7koGghFVFETsr+pDVGotKOJ8', '2026-02-25 12:45:00-03'),
('00000000-0000-0000-0000-000000001009', 'Isabela Nunes', 'isabela.nunes@example.com', '$argon2id$v=19$m=19456,p=1,t=2$f71xZ/TSZKyNNVW1jovrMQ$r0ASQQBo+CCkLbLBDf1k897Zt4ItQ8isJlb96gEgaFg', '2026-01-10 16:10:00-03'),
('00000000-0000-0000-0000-000000001010', 'João Pereira', 'joao.pereira@example.com', '$argon2id$v=19$m=19456,p=1,t=2$z23ZtrT/CGz0H/NO8OkqWQ$7o5qhdpIquL8mDkh/qBO2Iynr/YZr4rT5oboIFJtCeI', '2026-04-28 20:00:00-03');

INSERT INTO darfs (id, user_id, reference_month, amount_paid, paid_at) VALUES
('00000000-0000-0000-0000-000000001701', '00000000-0000-0000-0000-000000001002', '2026-03-01', 679.4, '2026-04-30'),
('00000000-0000-0000-0000-000000001702', '00000000-0000-0000-0000-000000001002', '2026-09-01', 40.8, '2026-10-30'),
('00000000-0000-0000-0000-000000001703', '00000000-0000-0000-0000-000000001003', '2026-04-01', 13.8, '2026-05-29'),
('00000000-0000-0000-0000-000000001704', '00000000-0000-0000-0000-000000001004', '2026-02-01', 44.27, '2026-03-31'),
('00000000-0000-0000-0000-000000001705', '00000000-0000-0000-0000-000000001004', '2026-08-01', 282, '2026-09-30'),
('00000000-0000-0000-0000-000000001706', '00000000-0000-0000-0000-000000001006', '2026-06-01', 296.43, '2026-07-31'),
('00000000-0000-0000-0000-000000001707', '00000000-0000-0000-0000-000000001008', '2026-07-01', 177.45, '2026-08-31'),
('00000000-0000-0000-0000-000000001708', '00000000-0000-0000-0000-000000001009', '2026-09-01', 128.41, '2026-10-30'),
('00000000-0000-0000-0000-000000001709', '00000000-0000-0000-0000-000000001010', '2026-06-01', 89.25, '2026-07-31'),
('00000000-0000-0000-0000-000000001710', '00000000-0000-0000-0000-000000001010', '2026-10-01', NULL, NULL);

INSERT INTO economic_indexes (id, code, name, periodicity, unit, source) VALUES
('00000000-0000-0000-0000-000000000901', 'CDI', 'CDI', 'DAILY', 'RATE_PERCENT', 'BCB SGS 12'),
('00000000-0000-0000-0000-000000000902', 'SELIC', 'Selic', 'DAILY', 'RATE_PERCENT', 'BCB SGS 11'),
('00000000-0000-0000-0000-000000000903', 'IPCA', 'IPCA', 'MONTHLY', 'RATE_PERCENT', 'BCB SGS 433'),
('00000000-0000-0000-0000-000000000904', 'IGPM', 'IGP-M', 'MONTHLY', 'RATE_PERCENT', 'BCB SGS 189'),
('00000000-0000-0000-0000-000000000905', 'IBOV', 'Ibovespa', 'DAILY', 'POINTS', 'B3');

INSERT INTO fii_monthly_reports (id, issuer_id, reference_month, version, net_worth, shares_outstanding, shareholders_count, dividend_yield_month) VALUES
('00000000-0000-0000-0000-000000001901', '00000000-0000-0000-0000-000000000427', '2026-08-01', 2, 7568317626.83, 70940261, 525374, 0.008425),
('00000000-0000-0000-0000-000000001902', '00000000-0000-0000-0000-000000000427', '2026-09-01', 1, 7535098792.61, 70940261, 537579, 0.006876),
('00000000-0000-0000-0000-000000001903', '00000000-0000-0000-0000-000000000423', '2026-08-01', 2, 7567668488.14, 45601713, 608345, 0.007027),
('00000000-0000-0000-0000-000000001904', '00000000-0000-0000-0000-000000000423', '2026-09-01', 1, 7546017797.39, 45601713, 613837, 0.007052),
('00000000-0000-0000-0000-000000001905', '00000000-0000-0000-0000-000000000428', '2026-08-01', 1, 3181472851.52, 24834204, 232516, 0.00741),
('00000000-0000-0000-0000-000000001906', '00000000-0000-0000-0000-000000000428', '2026-09-01', 1, 3176116740.57, 24834204, 233809, 0.007417),
('00000000-0000-0000-0000-000000001907', '00000000-0000-0000-0000-000000000429', '2026-08-01', 2, 10991179817.17, 107089622, 586131, 0.011217),
('00000000-0000-0000-0000-000000001908', '00000000-0000-0000-0000-000000000429', '2026-09-01', 1, 10984431830.65, 107089622, 593709, 0.01101),
('00000000-0000-0000-0000-000000001909', '00000000-0000-0000-0000-000000000425', '2026-08-01', 2, 4613026520.42, 28204047, 313382, 0.006733),
('00000000-0000-0000-0000-000000001910', '00000000-0000-0000-0000-000000000425', '2026-09-01', 1, 4615296750.95, 28204047, 313851, 0.006725),
('00000000-0000-0000-0000-000000001911', '00000000-0000-0000-0000-000000000422', '2026-08-01', 1, 5252427199.9, 567206273, 1529305, 0.010126),
('00000000-0000-0000-0000-000000001912', '00000000-0000-0000-0000-000000000422', '2026-09-01', 1, 5304823085.04, 567206273, 1570595, 0.010614),
('00000000-0000-0000-0000-000000001913', '00000000-0000-0000-0000-000000000426', '2026-08-01', 1, 3328225550.62, 28828640, 345414, 0.007298),
('00000000-0000-0000-0000-000000001914', '00000000-0000-0000-0000-000000000426', '2026-09-01', 1, 3338022866.46, 28828640, 346772, 0.007298),
('00000000-0000-0000-0000-000000001915', '00000000-0000-0000-0000-000000000424', '2026-08-01', 2, 6902667484.7, 64308055, 785753, 0.008757),
('00000000-0000-0000-0000-000000001916', '00000000-0000-0000-0000-000000000424', '2026-09-01', 1, 6904091273.75, 64308055, 795394, -0.001103);

INSERT INTO fii_quarterly_reports (id, issuer_id, reference_date, version) VALUES
('00000000-0000-0000-0000-000000002001', '00000000-0000-0000-0000-000000000427', '2026-03-31', 2),
('00000000-0000-0000-0000-000000002002', '00000000-0000-0000-0000-000000000427', '2026-06-30', 1),
('00000000-0000-0000-0000-000000002003', '00000000-0000-0000-0000-000000000449', '2026-06-30', 1),
('00000000-0000-0000-0000-000000002004', '00000000-0000-0000-0000-000000000423', '2026-03-31', 2),
('00000000-0000-0000-0000-000000002005', '00000000-0000-0000-0000-000000000423', '2026-06-30', 1),
('00000000-0000-0000-0000-000000002006', '00000000-0000-0000-0000-000000000428', '2026-03-31', 2),
('00000000-0000-0000-0000-000000002007', '00000000-0000-0000-0000-000000000428', '2026-06-30', 1),
('00000000-0000-0000-0000-000000002008', '00000000-0000-0000-0000-000000000429', '2026-03-31', 1),
('00000000-0000-0000-0000-000000002009', '00000000-0000-0000-0000-000000000429', '2026-06-30', 1),
('00000000-0000-0000-0000-000000002010', '00000000-0000-0000-0000-000000000425', '2026-03-31', 1),
('00000000-0000-0000-0000-000000002011', '00000000-0000-0000-0000-000000000425', '2026-06-30', 1),
('00000000-0000-0000-0000-000000002012', '00000000-0000-0000-0000-000000000422', '2026-03-31', 1),
('00000000-0000-0000-0000-000000002013', '00000000-0000-0000-0000-000000000422', '2026-06-30', 1),
('00000000-0000-0000-0000-000000002014', '00000000-0000-0000-0000-000000000426', '2026-03-31', 3),
('00000000-0000-0000-0000-000000002015', '00000000-0000-0000-0000-000000000426', '2026-06-30', 1),
('00000000-0000-0000-0000-000000002016', '00000000-0000-0000-0000-000000000424', '2026-03-31', 1),
('00000000-0000-0000-0000-000000002017', '00000000-0000-0000-0000-000000000424', '2026-06-30', 2);

INSERT INTO fii_report_properties (fii_quarterly_report_id, item_number, name, address, property_class, area, vacancy_rate, delinquency_rate, revenue_share, leased_rate) VALUES
('00000000-0000-0000-0000-000000002003', 1, 'ÍCONO PARQUE - FLAMENGO', 'R. Machado de Assis, 40 - Flamengo, Rio de Janeiro - RJ, 22220-060', 'RENT_FINISHED', 2082.62, 0.8333, 0, 0.090622, NULL),
('00000000-0000-0000-0000-000000002003', 26, 'PISCINA DE ONDAS', 'Baia Formosa, em zona urbana do Município de Armação dos Búzios/RJ', 'RENT_UNDER_CONSTRUCTION', NULL, NULL, NULL, NULL, 0),
('00000000-0000-0000-0000-000000002003', 45, 'BARAO DA TORRE, 662', 'Rua Barão da Torre, 662 - Ipanema - Rio de Janeiro - RJ', 'SALE_UNDER_CONSTRUCTION', NULL, NULL, NULL, NULL, NULL),
('00000000-0000-0000-0000-000000002003', 55, 'ARETÊ - TORIBA LESTE (SUL A/B/C)', 'Praia Rasa, Búzios - RJ', 'SALE_FINISHED', NULL, NULL, NULL, NULL, NULL),
('00000000-0000-0000-0000-000000002005', 1, 'Itupeva G200', 'Estrada Joaquim Bueno Neto, 9835, Itupeva, SP', 'RENT_FINISHED', 89976.04, 0, 0, 0.031818, NULL),
('00000000-0000-0000-0000-000000002005', 2, 'Bralog - CLCR', '-', 'RENT_FINISHED', 48964.11, 0, 0, 0.019892, NULL),
('00000000-0000-0000-0000-000000002005', 3, 'HGLG Extrema II Fernão Dias', 'Rua Maria Margarida Pinto Dona Belinha, nº 742, pavilhão B, módulo 3, Bairro dos Pires', 'RENT_FINISHED', 57437.15, 0, 0, 0.026315, NULL),
('00000000-0000-0000-0000-000000002005', 4, 'Vinhedo', 'Avenida das Indústrias, s/n, CPI 5000, Vinhedo, SP', 'RENT_FINISHED', 132352.72, 0, 0, 0.088266, NULL),
('00000000-0000-0000-0000-000000002005', 5, 'Syslog', 'Parque Duque, Duque de Caxias - RJ, 25085-009', 'RENT_FINISHED', 27946.44, 0.09816, 0, 0.008841, NULL),
('00000000-0000-0000-0000-000000002005', 6, 'Itupeva G300', 'Estrada Joaquim Bueno Neto, 9835, Itupeva, SP', 'RENT_FINISHED', 69743.6, 0, 0, 0.022828, NULL),
('00000000-0000-0000-0000-000000002011', 1, 'Buenos Aires Corporate', 'Rua Buenos Aires, 15, Centro, Rio de Janeiro - RJ', 'RENT_FINISHED', 6886.88, 0.01851, 0.00465198, 0.002941, NULL),
('00000000-0000-0000-0000-000000002011', 2, 'Boulevard Corporate Tower', 'Avenida dos Andradas, 3000, Santa Efigênia, Belo Horizonte - MG', 'RENT_FINISHED', 20426.18, 0, 0, 0.063043, NULL),
('00000000-0000-0000-0000-000000002013', 1, 'ST Louis - Unidade 23', 'Rua Franz Schubert, 180, Sem Complemento, Jardim Paulistano, São Paulo/SP, Brasil, 01454-020', 'SALE_FINISHED', 215, NULL, NULL, NULL, NULL),
('00000000-0000-0000-0000-000000002013', 2, 'Edificio Centro Executivo do Paco', 'Avenida Jose Caballero, 283, Sem Complemento, Vila Bastos, Santo André/SP, Brasil, 09040-210', 'SALE_FINISHED', 258.52, NULL, NULL, NULL, NULL);

INSERT INTO financial_statements (id, issuer_id, filing_type, fiscal_year_start, period_end, version, filed_at, common_shares, preferred_shares, treasury_common, treasury_preferred) VALUES
('00000000-0000-0000-0000-000000001801', '00000000-0000-0000-0000-000000000401', 'DFP', '2025-01-01', '2025-12-31', 1, '2026-03-05 00:00:00-03', 7442231382, 5446501379, 0, 0),
('00000000-0000-0000-0000-000000001802', '00000000-0000-0000-0000-000000000405', 'DFP', '2025-01-01', '2025-12-31', 2, '2026-03-25 00:00:00-03', 5303870781, 5288141247, 7500000, 7500000),
('00000000-0000-0000-0000-000000001803', '00000000-0000-0000-0000-000000000406', 'DFP', '2025-01-01', '2025-12-31', 1, '2026-02-25 00:00:00-03', 4197317998, 0, 1622025, 0),
('00000000-0000-0000-0000-000000001804', '00000000-0000-0000-0000-000000000408', 'DFP', '2025-01-01', '2025-12-31', 1, '2026-02-11 00:00:00-03', 2312800469, 3928678381, 21208284, 84842901),
('00000000-0000-0000-0000-000000001805', '00000000-0000-0000-0000-000000000409', 'DFP', '2025-01-01', '2025-12-31', 1, '2026-02-11 00:00:00-03', 5730834040, 0, 22370399, 0),
('00000000-0000-0000-0000-000000001806', '00000000-0000-0000-0000-000000000410', 'DFP', '2025-01-01', '2025-12-31', 1, '2026-02-26 00:00:00-03', 5266500000, 0, 231938708, 0),
('00000000-0000-0000-0000-000000001807', '00000000-0000-0000-0000-000000000411', 'DFP', '2025-01-01', '2025-12-31', 1, '2026-02-10 00:00:00-03', 1264117615, 0, 28208827, 0),
('00000000-0000-0000-0000-000000001808', '00000000-0000-0000-0000-000000000413', 'DFP', '2025-01-01', '2025-12-31', 1, '2026-02-26 00:00:00-03', 1082620720, 41638625, 28136325, 1082149),
('00000000-0000-0000-0000-000000001809', '00000000-0000-0000-0000-000000000401', 'ITR', '2026-01-01', '2026-06-30', 1, '2026-08-06 00:00:00-03', 7442231382, 5446501379, 0, 0),
('00000000-0000-0000-0000-000000001810', '00000000-0000-0000-0000-000000000406', 'ITR', '2026-01-01', '2026-06-30', 1, '2026-07-22 00:00:00-03', 4197317998, 0, 1488307, 0),
('00000000-0000-0000-0000-000000001811', '00000000-0000-0000-0000-000000000405', 'ITR', '2026-01-01', '2026-06-30', 1, '2026-08-05 00:00:00-03', 5303870781, 5288141247, 10650000, 10650000);

INSERT INTO fixed_income_types (id, economic_index_id, name, semiannual_interest) VALUES
('00000000-0000-0000-0000-000000000601', '00000000-0000-0000-0000-000000000902', 'Tesouro Selic', false),
('00000000-0000-0000-0000-000000000602', NULL, 'Tesouro Prefixado', false),
('00000000-0000-0000-0000-000000000603', NULL, 'Tesouro Prefixado com Juros Semestrais', true),
('00000000-0000-0000-0000-000000000604', '00000000-0000-0000-0000-000000000903', 'Tesouro IPCA+', false),
('00000000-0000-0000-0000-000000000605', '00000000-0000-0000-0000-000000000903', 'Tesouro IPCA+ com Juros Semestrais', true),
('00000000-0000-0000-0000-000000000606', '00000000-0000-0000-0000-000000000904', 'Tesouro IGPM+ com Juros Semestrais', true),
('00000000-0000-0000-0000-000000000607', '00000000-0000-0000-0000-000000000903', 'Tesouro Educa+', false),
('00000000-0000-0000-0000-000000000608', '00000000-0000-0000-0000-000000000903', 'Tesouro Renda+ Aposentadoria Extra', false);

INSERT INTO fixed_income_bonds (asset_id, fixed_income_type_id, maturity_date) VALUES
('00000000-0000-0000-0000-000000000551', '00000000-0000-0000-0000-000000000601', '2027-03-01'),
('00000000-0000-0000-0000-000000000552', '00000000-0000-0000-0000-000000000601', '2029-03-01'),
('00000000-0000-0000-0000-000000000553', '00000000-0000-0000-0000-000000000602', '2028-01-01'),
('00000000-0000-0000-0000-000000000554', '00000000-0000-0000-0000-000000000603', '2031-01-01'),
('00000000-0000-0000-0000-000000000555', '00000000-0000-0000-0000-000000000604', '2029-05-15'),
('00000000-0000-0000-0000-000000000556', '00000000-0000-0000-0000-000000000604', '2035-05-15'),
('00000000-0000-0000-0000-000000000557', '00000000-0000-0000-0000-000000000605', '2032-08-15'),
('00000000-0000-0000-0000-000000000558', '00000000-0000-0000-0000-000000000606', '2031-01-01'),
('00000000-0000-0000-0000-000000000559', '00000000-0000-0000-0000-000000000607', '2030-12-15'),
('00000000-0000-0000-0000-000000000560', '00000000-0000-0000-0000-000000000608', '2049-12-15');

INSERT INTO fixed_income_prices (asset_id, base_date, buy_rate, sell_rate, buy_price, sell_price) VALUES
('00000000-0000-0000-0000-000000000551', '2026-02-03', 0.0002, 0.0003, 18323.32, 18311.23),
('00000000-0000-0000-0000-000000000551', '2026-03-10', 0, 0.0001, 18559.93, 18547.86),
('00000000-0000-0000-0000-000000000551', '2026-11-05', 0.0002, 0.0003, 20240.75, 20229.76),
('00000000-0000-0000-0000-000000000551', '2026-11-10', 0.0002, 0.0003, 20271.62, 20260.66),
('00000000-0000-0000-0000-000000000551', '2026-11-11', 0.0002, 0.0003, 20281.94, 20270.97),
('00000000-0000-0000-0000-000000000552', '2026-02-03', 0.0006, 0.0007, 18292.29, 18276.54),
('00000000-0000-0000-0000-000000000552', '2026-03-10', 0.0006, 0.0007, 18530.01, 18514.25),
('00000000-0000-0000-0000-000000000552', '2026-11-05', 0.0006, 0.0007, 20216.19, 20201.19),
('00000000-0000-0000-0000-000000000552', '2026-11-10', 0.0005, 0.0006, 20248.13, 20233.12),
('00000000-0000-0000-0000-000000000552', '2026-11-11', 0.0005, 0.0006, 20258.59, 20243.58),
('00000000-0000-0000-0000-000000000553', '2026-02-03', 0.1263, 0.1275, 798.41, 796.42),
('00000000-0000-0000-0000-000000000553', '2026-03-10', 0.1305, 0.1317, 801.73, 799.8),
('00000000-0000-0000-0000-000000000553', '2026-11-05', 0.1436, 0.1448, 857.37, 855.88),
('00000000-0000-0000-0000-000000000553', '2026-11-10', 0.1408, 0.142, 861.13, 859.65),
('00000000-0000-0000-0000-000000000553', '2026-11-11', 0.1413, 0.1425, 861.15, 859.68),
('00000000-0000-0000-0000-000000000554', '2026-02-03', 0.1322, 0.1334, 904.3, 900.14),
('00000000-0000-0000-0000-000000000554', '2026-03-10', 0.1362, 0.1374, 902.48, 898.42),
('00000000-0000-0000-0000-000000000554', '2026-11-05', 0.1526, 0.1538, 887.07, 883.54),
('00000000-0000-0000-0000-000000000554', '2026-11-10', 0.1496, 0.1508, 896.21, 892.65),
('00000000-0000-0000-0000-000000000554', '2026-11-11', 0.1501, 0.1513, 895.43, 891.87),
('00000000-0000-0000-0000-000000000555', '2026-02-03', 0.0756, 0.0768, 3629.01, 3614.49),
('00000000-0000-0000-0000-000000000555', '2026-03-10', 0.0765, 0.0777, 3667.89, 3653.14),
('00000000-0000-0000-0000-000000000555', '2026-11-05', 0.0776, 0.0788, 3962.27, 3949.84),
('00000000-0000-0000-0000-000000000555', '2026-11-10', 0.0751, 0.0763, 3990.06, 3977.6),
('00000000-0000-0000-0000-000000000555', '2026-11-11', 0.0746, 0.0758, 3996.08, 3983.62),
('00000000-0000-0000-0000-000000000556', '2026-02-03', 0.0736, 0.0748, 2389.62, 2364.25),
('00000000-0000-0000-0000-000000000556', '2026-03-10', 0.0746, 0.0758, 2400.72, 2375.19),
('00000000-0000-0000-0000-000000000556', '2026-11-05', 0.0794, 0.0806, 2500.9, 2476.57),
('00000000-0000-0000-0000-000000000556', '2026-11-10', 0.0771, 0.0783, 2549.56, 2524.76),
('00000000-0000-0000-0000-000000000556', '2026-11-11', 0.077, 0.0782, 2552.48, 2527.66),
('00000000-0000-0000-0000-000000000557', '2026-02-03', 0.0757, 0.0769, 4379, 4351.65),
('00000000-0000-0000-0000-000000000557', '2026-03-10', 0.0765, 0.0777, 4283.25, 4255.64),
('00000000-0000-0000-0000-000000000557', '2026-11-05', 0.0789, 0.0801, 4447.21, 4421.74),
('00000000-0000-0000-0000-000000000557', '2026-11-10', 0.0767, 0.0779, 4496.79, 4471.06),
('00000000-0000-0000-0000-000000000557', '2026-11-11', 0.0764, 0.0776, 4504.47, 4478.7),
('00000000-0000-0000-0000-000000000558', '2026-02-03', 0.0796, 0.0808, 7567.19, 7532.01),
('00000000-0000-0000-0000-000000000558', '2026-03-10', 0.0791, 0.0803, 7575.95, 7541.9),
('00000000-0000-0000-0000-000000000558', '2026-11-05', 0.0782, 0.0794, 8015.82, 7981.58),
('00000000-0000-0000-0000-000000000558', '2026-11-10', 0.0767, 0.0779, 8071.67, 8037.28),
('00000000-0000-0000-0000-000000000558', '2026-11-11', 0.0764, 0.0776, 8083.81, 8049.4),
('00000000-0000-0000-0000-000000000559', '2026-02-03', 0.0777, 0.0789, 3790.99, 3779.89),
('00000000-0000-0000-0000-000000000559', '2026-03-10', 0.0781, 0.0793, 3761.85, 3750.56),
('00000000-0000-0000-0000-000000000559', '2026-11-05', 0.076, 0.0772, 3437.43, 3428.76),
('00000000-0000-0000-0000-000000000559', '2026-11-10', 0.0735, 0.0747, 3457.09, 3448.41),
('00000000-0000-0000-0000-000000000559', '2026-11-11', 0.0729, 0.0741, 3462.03, 3453.36),
('00000000-0000-0000-0000-000000000560', '2026-02-03', 0.0721, 0.0733, 1900.37, 1875.21),
('00000000-0000-0000-0000-000000000560', '2026-03-10', 0.0721, 0.0733, 1925.22, 1899.69),
('00000000-0000-0000-0000-000000000560', '2026-11-05', 0.0767, 0.0779, 1985.68, 1961.44),
('00000000-0000-0000-0000-000000000560', '2026-11-10', 0.0751, 0.0763, 2020.06, 1995.31),
('00000000-0000-0000-0000-000000000560', '2026-11-11', 0.0753, 0.0765, 2016.75, 1992.06);

INSERT INTO portfolios (id, user_id, name, created_at) VALUES
('00000000-0000-0000-0000-000000001101', '00000000-0000-0000-0000-000000001001', 'Longo prazo', '2026-01-05 08:30:00-03'),
('00000000-0000-0000-0000-000000001102', '00000000-0000-0000-0000-000000001001', 'Dividendos', '2025-02-12 09:10:00-03'),
('00000000-0000-0000-0000-000000001103', '00000000-0000-0000-0000-000000001001', 'Testes FII', '2026-10-29 17:00:00-03'),
('00000000-0000-0000-0000-000000001104', '00000000-0000-0000-0000-000000001002', 'Ações BR', '2026-01-10 19:00:00-03'),
('00000000-0000-0000-0000-000000001105', '00000000-0000-0000-0000-000000001003', 'Renda FII', '2025-12-01 11:00:00-03'),
('00000000-0000-0000-0000-000000001106', '00000000-0000-0000-0000-000000001004', 'Internacional', '2026-01-20 22:00:00-03'),
('00000000-0000-0000-0000-000000001107', '00000000-0000-0000-0000-000000001005', 'Reserva e cripto', '2026-02-01 10:30:00-03'),
('00000000-0000-0000-0000-000000001108', '00000000-0000-0000-0000-000000001006', 'Corretora XP', '2026-01-02 15:00:00-03'),
('00000000-0000-0000-0000-000000001109', '00000000-0000-0000-0000-000000001008', 'Aposentadoria', '2026-03-01 09:00:00-03'),
('00000000-0000-0000-0000-000000001110', '00000000-0000-0000-0000-000000001008', 'Reserva', '2026-03-01 09:05:00-03'),
('00000000-0000-0000-0000-000000001111', '00000000-0000-0000-0000-000000001009', 'Carteira principal', '2026-01-12 13:00:00-03'),
('00000000-0000-0000-0000-000000001112', '00000000-0000-0000-0000-000000001010', 'Bolsa e BDR', '2026-05-01 10:00:00-03');

INSERT INTO import_batches (id, portfolio_id, file_name, file_sha256, status, row_count, imported_at, confirmed_at) VALUES
('00000000-0000-0000-0000-000000001201', '00000000-0000-0000-0000-000000001108', 'notas-corretagem-2026-01-02.csv', 'd27055481faa2de2967775d4db8e91428f0a67c378e8b652fd150c47ad14d5a6', 'CONFIRMED', 4, '2026-03-01 10:12:00-03', '2026-03-01 10:15:00-03'),
('00000000-0000-0000-0000-000000001202', '00000000-0000-0000-0000-000000001108', 'notas-corretagem-2026-06.csv', 'ccdb050fd49c1e80c986e0bccb555ae3ad5ec168b020a65bc83af4cacb97a4c1', 'CONFIRMED', 3, '2026-07-01 20:02:00-03', '2026-07-01 20:04:00-03'),
('00000000-0000-0000-0000-000000001203', '00000000-0000-0000-0000-000000001108', 'notas-corretagem-2026-06-copia.csv', '4e4b26f38cbc9ac450f0644f0ef0bc5934ad276d2146f793ef606df6666d4d1a', 'DISCARDED', 3, '2026-07-01 20:06:00-03', NULL),
('00000000-0000-0000-0000-000000001204', '00000000-0000-0000-0000-000000001108', 'notas-corretagem-2026-10.csv', '7a2725b5b26832d03d509e1007797de9414c21851e3893d02a5ec9e0f72f8232', 'PENDING', 2, '2026-11-10 21:30:00-03', NULL),
('00000000-0000-0000-0000-000000001205', '00000000-0000-0000-0000-000000001104', 'extrato-btg-2026-01.csv', 'cdd2fecf51cd476f99340458c74595cc693fd03b8c4c914e4aa6336645695474', 'CONFIRMED', 2, '2026-01-13 19:00:00-03', '2026-01-13 19:01:00-03'),
('00000000-0000-0000-0000-000000001206', '00000000-0000-0000-0000-000000001104', 'extrato-btg-2026-03.csv', '04ccc16bf24d5a7e2b98b038631c7cd3ab60a9a9f1254cf11f071eca2ad11f30', 'DISCARDED', 1, '2026-03-19 08:40:00-03', NULL),
('00000000-0000-0000-0000-000000001207', '00000000-0000-0000-0000-000000001111', 'notas-genial-2026-01.csv', '06fdc5b243bd3ff34ac47268f6479a08d9facc74bcaf591a31b4b2d46eb58505', 'CONFIRMED', 2, '2026-01-16 12:00:00-03', '2026-01-16 12:03:00-03'),
('00000000-0000-0000-0000-000000001208', '00000000-0000-0000-0000-000000001112', 'notas-santander-2026-05.csv', 'e34ce52216363876bd96de14bb52e8fb99f0d293200c01560fe74abeb745a912', 'CONFIRMED', 2, '2026-05-06 18:30:00-03', '2026-05-06 18:31:00-03'),
('00000000-0000-0000-0000-000000001209', '00000000-0000-0000-0000-000000001106', 'notas-inter-2026-11.csv', '95b68e90169cb6b1d6ee8f92d81d6f04616a58f1bf784842c06183f3fe1c41ef', 'PENDING', 3, '2026-11-12 23:10:00-03', NULL),
('00000000-0000-0000-0000-000000001210', '00000000-0000-0000-0000-000000001105', 'notas-nuinvest-2025-12.csv', 'c927af2bdfa06fb1a46e84e1ca46b145dc0705d7e8997d5c7121a8f908bdbb2b', 'DISCARDED', 2, '2025-12-11 09:00:00-03', NULL);

INSERT INTO income_distributions (id, asset_id, type, record_date, payment_date, amount_per_share, source) VALUES
('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000502', 'JCP', '2025-12-22', '2026-02-20', 0.47160378, 'B3'),
('00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000502', 'DIVIDEND', '2025-12-22', '2026-03-20', 0.29642144, 'B3'),
('00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000502', 'JCP', '2025-12-22', '2026-03-20', 0.17518233, 'B3'),
('00000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000502', 'JCP', '2026-04-22', '2026-05-20', 0.31311454, 'B3'),
('00000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000502', 'JCP', '2026-04-22', '2026-06-22', 0.31311454, 'B3'),
('00000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000000502', 'JCP', '2026-06-01', '2026-08-20', 0.35048636, 'B3'),
('00000000-0000-0000-0000-000000000007', '00000000-0000-0000-0000-000000000502', 'JCP', '2026-06-01', '2026-09-21', 0.35048636, 'B3'),
('00000000-0000-0000-0000-000000000008', '00000000-0000-0000-0000-000000000502', 'JCP', '2026-08-21', '2026-11-23', 0.67407131, 'B3'),
('00000000-0000-0000-0000-000000000009', '00000000-0000-0000-0000-000000000502', 'DIVIDEND', '2026-08-21', '2026-12-21', 0.47156696, 'B3'),
('00000000-0000-0000-0000-000000000010', '00000000-0000-0000-0000-000000000502', 'JCP', '2026-08-21', '2026-12-21', 0.20250435, 'B3'),
('00000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-000000000507', 'JCP', '2025-12-29', '2026-07-31', 0.38630982, 'B3'),
('00000000-0000-0000-0000-000000000012', '00000000-0000-0000-0000-000000000507', 'JCP', '2026-01-02', '2026-02-02', 0.01897481, 'B3'),
('00000000-0000-0000-0000-000000000013', '00000000-0000-0000-0000-000000000507', 'JCP', '2026-04-06', '2026-09-15', 0.29733852, 'B3'),
('00000000-0000-0000-0000-000000000014', '00000000-0000-0000-0000-000000000507', 'JCP', '2026-07-03', '2026-09-15', 0.34689494, 'B3'),
('00000000-0000-0000-0000-000000000015', '00000000-0000-0000-0000-000000000507', 'JCP', '2026-10-13', '2027-04-30', 0.35624459, 'B3'),
('00000000-0000-0000-0000-000000000016', '00000000-0000-0000-0000-000000000507', 'JCP', '2026-11-03', '2026-12-01', 0.01897481, 'B3'),
('00000000-0000-0000-0000-000000000017', '00000000-0000-0000-0000-000000000525', 'FII_INCOME', '2026-01-30', '2026-02-13', 1.1, 'B3'),
('00000000-0000-0000-0000-000000000018', '00000000-0000-0000-0000-000000000525', 'FII_INCOME', '2026-02-27', '2026-03-13', 1.1, 'B3'),
('00000000-0000-0000-0000-000000000019', '00000000-0000-0000-0000-000000000525', 'FII_INCOME', '2026-03-31', '2026-04-15', 1.1, 'B3'),
('00000000-0000-0000-0000-000000000020', '00000000-0000-0000-0000-000000000525', 'FII_INCOME', '2026-04-30', '2026-05-15', 1.1, 'B3'),
('00000000-0000-0000-0000-000000000021', '00000000-0000-0000-0000-000000000525', 'FII_INCOME', '2026-05-29', '2026-06-15', 1.1, 'B3'),
('00000000-0000-0000-0000-000000000022', '00000000-0000-0000-0000-000000000525', 'FII_INCOME', '2026-06-30', '2026-07-14', 1.1, 'B3'),
('00000000-0000-0000-0000-000000000023', '00000000-0000-0000-0000-000000000525', 'FII_INCOME', '2026-07-31', '2026-08-14', 1.17, 'B3'),
('00000000-0000-0000-0000-000000000024', '00000000-0000-0000-0000-000000000525', 'FII_INCOME', '2026-08-31', '2026-09-15', 1.17, 'B3'),
('00000000-0000-0000-0000-000000000025', '00000000-0000-0000-0000-000000000525', 'FII_INCOME', '2026-09-30', '2026-10-15', 1.17, 'B3'),
('00000000-0000-0000-0000-000000000026', '00000000-0000-0000-0000-000000000525', 'FII_INCOME', '2026-10-30', '2026-11-16', 1.17, 'B3');

INSERT INTO index_values (economic_index_id, reference_date, value) VALUES
('00000000-0000-0000-0000-000000000901', '2026-10-29', 0.050788),
('00000000-0000-0000-0000-000000000901', '2026-10-30', 0.050788),
('00000000-0000-0000-0000-000000000901', '2026-11-03', 0.050788),
('00000000-0000-0000-0000-000000000901', '2026-11-04', 0.050788),
('00000000-0000-0000-0000-000000000901', '2026-11-05', 0.050788),
('00000000-0000-0000-0000-000000000901', '2026-11-06', 0.050788),
('00000000-0000-0000-0000-000000000901', '2026-11-09', 0.050788),
('00000000-0000-0000-0000-000000000901', '2026-11-10', 0.050788),
('00000000-0000-0000-0000-000000000901', '2026-11-11', 0.050788),
('00000000-0000-0000-0000-000000000901', '2026-11-12', 0.050788),
('00000000-0000-0000-0000-000000000903', '2026-01-01', 0.33),
('00000000-0000-0000-0000-000000000903', '2026-02-01', 0.7),
('00000000-0000-0000-0000-000000000903', '2026-03-01', 0.88),
('00000000-0000-0000-0000-000000000903', '2026-04-01', 0.67),
('00000000-0000-0000-0000-000000000903', '2026-05-01', 0.58),
('00000000-0000-0000-0000-000000000903', '2026-06-01', 0.16),
('00000000-0000-0000-0000-000000000903', '2026-07-01', 0.07),
('00000000-0000-0000-0000-000000000903', '2026-08-01', -0.32),
('00000000-0000-0000-0000-000000000903', '2026-09-01', 0.82),
('00000000-0000-0000-0000-000000000903', '2026-10-01', 0.14),
('00000000-0000-0000-0000-000000000905', '2026-10-29', 169186.42),
('00000000-0000-0000-0000-000000000905', '2026-10-30', 167921.8),
('00000000-0000-0000-0000-000000000905', '2026-11-03', 165528.92),
('00000000-0000-0000-0000-000000000905', '2026-11-04', 167563.47),
('00000000-0000-0000-0000-000000000905', '2026-11-05', 166191.45),
('00000000-0000-0000-0000-000000000905', '2026-11-06', 168498.45),
('00000000-0000-0000-0000-000000000905', '2026-11-09', 172236.05),
('00000000-0000-0000-0000-000000000905', '2026-11-10', 171336.99),
('00000000-0000-0000-0000-000000000905', '2026-11-11', 172060.43),
('00000000-0000-0000-0000-000000000905', '2026-11-12', 171324.31);

INSERT INTO indicators (id, code, name, indicator_group, formula, unit, applies_to) VALUES
('00000000-0000-0000-0000-000000002301', 'PL', 'P/L', 'VALUATION', 'Preço da ação / lucro por ação (LPA)', 'RATIO', 'STOCK'),
('00000000-0000-0000-0000-000000002302', 'PVP', 'P/VP', 'VALUATION', 'Preço da ação / valor patrimonial por ação (VPA)', 'RATIO', 'STOCK'),
('00000000-0000-0000-0000-000000002303', 'DY', 'Dividend yield', 'VALUATION', 'Proventos por ação com data-com nos últimos 12 meses / preço da ação', 'PERCENT', 'STOCK'),
('00000000-0000-0000-0000-000000002304', 'EV_EBITDA', 'EV/EBITDA', 'VALUATION', '(Valor de mercado + dívida líquida) / EBITDA dos últimos 12 meses', 'RATIO', 'STOCK'),
('00000000-0000-0000-0000-000000002305', 'LPA', 'Lucro por ação', 'VALUATION', 'Lucro líquido dos últimos 12 meses / (ações emitidas − ações em tesouraria)', 'CURRENCY', 'STOCK'),
('00000000-0000-0000-0000-000000002306', 'VPA', 'Valor patrimonial por ação', 'VALUATION', 'Patrimônio líquido / (ações emitidas − ações em tesouraria)', 'CURRENCY', 'STOCK'),
('00000000-0000-0000-0000-000000002307', 'MARG_LIQ', 'Margem líquida', 'EFFICIENCY', 'Lucro líquido / receita líquida, últimos 12 meses', 'PERCENT', 'STOCK'),
('00000000-0000-0000-0000-000000002308', 'MARG_EBITDA', 'Margem EBITDA', 'EFFICIENCY', 'EBITDA / receita líquida, últimos 12 meses', 'PERCENT', 'STOCK'),
('00000000-0000-0000-0000-000000002309', 'ROE', 'ROE', 'PROFITABILITY', 'Lucro líquido dos últimos 12 meses / patrimônio líquido', 'PERCENT', 'STOCK'),
('00000000-0000-0000-0000-000000002310', 'ROA', 'ROA', 'PROFITABILITY', 'Lucro líquido dos últimos 12 meses / ativo total', 'PERCENT', 'STOCK'),
('00000000-0000-0000-0000-000000002311', 'DL_EBITDA', 'Dívida líquida / EBITDA', 'DEBT', '(Empréstimos e financiamentos − caixa e equivalentes) / EBITDA dos últimos 12 meses', 'RATIO', 'STOCK'),
('00000000-0000-0000-0000-000000002312', 'CAGR_LUC5', 'CAGR do lucro (5 anos)', 'GROWTH', '(Lucro líquido do último exercício / lucro líquido de 5 exercícios antes)^(1/5) − 1', 'PERCENT', 'STOCK'),
('00000000-0000-0000-0000-000000002313', 'FII_DY', 'Dividend yield do FII', 'FII', 'Rendimentos por cota com data-com nos últimos 12 meses / preço da cota', 'PERCENT', 'FII'),
('00000000-0000-0000-0000-000000002314', 'FII_PVP', 'P/VP do FII', 'FII', 'Preço da cota / (patrimônio líquido / cotas emitidas) do último informe mensal', 'RATIO', 'FII'),
('00000000-0000-0000-0000-000000002315', 'FII_VAC', 'Vacância física', 'FII', 'Média da vacância dos imóveis de renda acabados do último informe trimestral, ponderada pela área', 'PERCENT', 'FII');

INSERT INTO operations (id, portfolio_id, asset_id, broker_id, import_batch_id, type, trade_date, quantity, unit_price, fees, sequence) VALUES
('00000000-0000-0000-0000-000000001301', '00000000-0000-0000-0000-000000001101', '00000000-0000-0000-0000-000000000502', '00000000-0000-0000-0000-000000000101', NULL, 'BUY', '2026-01-05', 100, 29.95, 5, 1),
('00000000-0000-0000-0000-000000001302', '00000000-0000-0000-0000-000000001101', '00000000-0000-0000-0000-000000000508', '00000000-0000-0000-0000-000000000101', NULL, 'BUY', '2026-01-05', 40, 36, 4.9, 2),
('00000000-0000-0000-0000-000000001303', '00000000-0000-0000-0000-000000001101', '00000000-0000-0000-0000-000000000524', '00000000-0000-0000-0000-000000000103', NULL, 'BUY', '2026-01-08', 200, 10.1, 4, 3),
('00000000-0000-0000-0000-000000001304', '00000000-0000-0000-0000-000000001101', '00000000-0000-0000-0000-000000000505', '00000000-0000-0000-0000-000000000102', NULL, 'BUY', '2026-01-20', 300, 9.85, 6, 4),
('00000000-0000-0000-0000-000000001305', '00000000-0000-0000-0000-000000001101', '00000000-0000-0000-0000-000000000508', '00000000-0000-0000-0000-000000000101', NULL, 'SELL', '2026-02-10', 40, 46.55, 4.3, 5),
('00000000-0000-0000-0000-000000001306', '00000000-0000-0000-0000-000000001101', '00000000-0000-0000-0000-000000000556', '00000000-0000-0000-0000-000000000101', NULL, 'BUY', '2026-03-02', 0.52, 3846.15384615, 0, 6),
('00000000-0000-0000-0000-000000001307', '00000000-0000-0000-0000-000000001101', '00000000-0000-0000-0000-000000000502', '00000000-0000-0000-0000-000000000101', NULL, 'BUY', '2026-03-14', 50, 36, 4.9, 7),
('00000000-0000-0000-0000-000000001308', '00000000-0000-0000-0000-000000001101', '00000000-0000-0000-0000-000000000524', '00000000-0000-0000-0000-000000000103', NULL, 'SELL', '2026-05-22', 50, 9.88, 0.4, 8),
('00000000-0000-0000-0000-000000001309', '00000000-0000-0000-0000-000000001101', '00000000-0000-0000-0000-000000000502', '00000000-0000-0000-0000-000000000101', NULL, 'SELL', '2026-06-02', 50, 38, 4.9, 9),
('00000000-0000-0000-0000-000000001310', '00000000-0000-0000-0000-000000001101', '00000000-0000-0000-0000-000000000561', '00000000-0000-0000-0000-000000000110', NULL, 'BUY', '2026-07-29', 0.0125, 328000, 0, 10),
('00000000-0000-0000-0000-000000001311', '00000000-0000-0000-0000-000000001101', '00000000-0000-0000-0000-000000000532', '00000000-0000-0000-0000-000000000102', NULL, 'BUY', '2026-10-28', 20, 118.3, 3, 11),
('00000000-0000-0000-0000-000000001312', '00000000-0000-0000-0000-000000001102', '00000000-0000-0000-0000-000000000525', '00000000-0000-0000-0000-000000000103', NULL, 'BUY', '2025-02-12', 10, 158.4, 1.9, 12),
('00000000-0000-0000-0000-000000001313', '00000000-0000-0000-0000-000000001102', '00000000-0000-0000-0000-000000000517', '00000000-0000-0000-0000-000000000101', NULL, 'BUY', '2025-05-06', 30, 35.1, 2.1, 13),
('00000000-0000-0000-0000-000000001314', '00000000-0000-0000-0000-000000001102', '00000000-0000-0000-0000-000000000525', '00000000-0000-0000-0000-000000000103', NULL, 'BUY', '2025-10-20', 10, 155.2, 1.9, 14),
('00000000-0000-0000-0000-000000001315', '00000000-0000-0000-0000-000000001102', '00000000-0000-0000-0000-000000000507', '00000000-0000-0000-0000-000000000101', NULL, 'BUY', '2026-01-12', 100, 15.8, 3.2, 15),
('00000000-0000-0000-0000-000000001316', '00000000-0000-0000-0000-000000001102', '00000000-0000-0000-0000-000000000517', '00000000-0000-0000-0000-000000000101', NULL, 'BUY', '2026-02-09', 20, 37.6, 1.8, 16),
('00000000-0000-0000-0000-000000001317', '00000000-0000-0000-0000-000000001102', '00000000-0000-0000-0000-000000000507', '00000000-0000-0000-0000-000000000105', NULL, 'BUY', '2026-03-02', 100, 17.1, 3.4, 17),
('00000000-0000-0000-0000-000000001318', '00000000-0000-0000-0000-000000001104', '00000000-0000-0000-0000-000000000502', '00000000-0000-0000-0000-000000000104', '00000000-0000-0000-0000-000000001205', 'BUY', '2026-01-12', 800, 30.5, 9.8, 18),
('00000000-0000-0000-0000-000000001319', '00000000-0000-0000-0000-000000001104', '00000000-0000-0000-0000-000000000503', '00000000-0000-0000-0000-000000000104', '00000000-0000-0000-0000-000000001205', 'BUY', '2026-01-12', 300, 62, 8.5, 19),
('00000000-0000-0000-0000-000000001320', '00000000-0000-0000-0000-000000001104', '00000000-0000-0000-0000-000000000502', '00000000-0000-0000-0000-000000000104', NULL, 'SELL', '2026-03-18', 800, 36.2, 11.2, 20),
('00000000-0000-0000-0000-000000001321', '00000000-0000-0000-0000-000000001104', '00000000-0000-0000-0000-000000000502', '00000000-0000-0000-0000-000000000104', NULL, 'BUY', '2026-05-04', 400, 33.1, 6, 21),
('00000000-0000-0000-0000-000000001322', '00000000-0000-0000-0000-000000001104', '00000000-0000-0000-0000-000000000503', '00000000-0000-0000-0000-000000000104', NULL, 'SELL', '2026-07-07', 300, 54, 6.9, 22),
('00000000-0000-0000-0000-000000001323', '00000000-0000-0000-0000-000000001104', '00000000-0000-0000-0000-000000000503', '00000000-0000-0000-0000-000000000104', NULL, 'BUY', '2026-08-11', 200, 57, 5, 23),
('00000000-0000-0000-0000-000000001324', '00000000-0000-0000-0000-000000001104', '00000000-0000-0000-0000-000000000502', '00000000-0000-0000-0000-000000000104', NULL, 'SELL', '2026-09-15', 400, 38.4, 7, 24),
('00000000-0000-0000-0000-000000001325', '00000000-0000-0000-0000-000000001104', '00000000-0000-0000-0000-000000000503', '00000000-0000-0000-0000-000000000104', NULL, 'SELL', '2026-09-15', 200, 60, 5.5, 25),
('00000000-0000-0000-0000-000000001326', '00000000-0000-0000-0000-000000001104', '00000000-0000-0000-0000-000000000504', '00000000-0000-0000-0000-000000000101', NULL, 'BUY', '2026-10-05', 200, 39.8, 4.5, 26),
('00000000-0000-0000-0000-000000001327', '00000000-0000-0000-0000-000000001105', '00000000-0000-0000-0000-000000000525', '00000000-0000-0000-0000-000000000103', NULL, 'BUY', '2025-12-10', 50, 156, 4, 27),
('00000000-0000-0000-0000-000000001328', '00000000-0000-0000-0000-000000001105', '00000000-0000-0000-0000-000000000524', '00000000-0000-0000-0000-000000000103', NULL, 'BUY', '2025-12-10', 1000, 9.7, 5, 28),
('00000000-0000-0000-0000-000000001329', '00000000-0000-0000-0000-000000001105', '00000000-0000-0000-0000-000000000524', '00000000-0000-0000-0000-000000000103', NULL, 'SELL', '2026-02-20', 300, 9.85, 1.5, 29),
('00000000-0000-0000-0000-000000001330', '00000000-0000-0000-0000-000000001105', '00000000-0000-0000-0000-000000000524', '00000000-0000-0000-0000-000000000103', NULL, 'SELL', '2026-04-14', 300, 9.8, 1.5, 30),
('00000000-0000-0000-0000-000000001331', '00000000-0000-0000-0000-000000001105', '00000000-0000-0000-0000-000000000527', '00000000-0000-0000-0000-000000000101', NULL, 'BUY', '2026-06-08', 20, 160, 2, 31),
('00000000-0000-0000-0000-000000001332', '00000000-0000-0000-0000-000000001106', '00000000-0000-0000-0000-000000000533', '00000000-0000-0000-0000-000000000108', NULL, 'BUY', '2026-01-22', 50, 380, 6, 32),
('00000000-0000-0000-0000-000000001333', '00000000-0000-0000-0000-000000001106', '00000000-0000-0000-0000-000000000538', '00000000-0000-0000-0000-000000000108', NULL, 'BUY', '2026-01-22', 300, 62, 5, 33),
('00000000-0000-0000-0000-000000001334', '00000000-0000-0000-0000-000000001106', '00000000-0000-0000-0000-000000000533', '00000000-0000-0000-0000-000000000108', NULL, 'SELL', '2026-02-24', 20, 395, 2.5, 34),
('00000000-0000-0000-0000-000000001335', '00000000-0000-0000-0000-000000001106', '00000000-0000-0000-0000-000000000538', '00000000-0000-0000-0000-000000000108', NULL, 'SELL', '2026-05-12', 300, 55, 4, 35),
('00000000-0000-0000-0000-000000001336', '00000000-0000-0000-0000-000000001106', '00000000-0000-0000-0000-000000000542', '00000000-0000-0000-0000-000000000108', NULL, 'BUY', '2026-06-03', 400, 30, 5, 36),
('00000000-0000-0000-0000-000000001337', '00000000-0000-0000-0000-000000001106', '00000000-0000-0000-0000-000000000542', '00000000-0000-0000-0000-000000000108', NULL, 'SELL', '2026-08-19', 400, 40, 6, 37),
('00000000-0000-0000-0000-000000001338', '00000000-0000-0000-0000-000000001107', '00000000-0000-0000-0000-000000000552', '00000000-0000-0000-0000-000000000101', NULL, 'BUY', '2026-02-03', 0.85, 18292.29, 0, 38),
('00000000-0000-0000-0000-000000001339', '00000000-0000-0000-0000-000000001107', '00000000-0000-0000-0000-000000000555', '00000000-0000-0000-0000-000000000101', NULL, 'BUY', '2026-03-10', 1.2, 3667.89, 0, 39),
('00000000-0000-0000-0000-000000001340', '00000000-0000-0000-0000-000000001107', '00000000-0000-0000-0000-000000000561', '00000000-0000-0000-0000-000000000111', NULL, 'BUY', '2026-04-02', 0.005, 346388, 0, 40),
('00000000-0000-0000-0000-000000001341', '00000000-0000-0000-0000-000000001107', '00000000-0000-0000-0000-000000000562', '00000000-0000-0000-0000-000000000111', NULL, 'BUY', '2026-05-15', 0.25, 11281.8, 0, 41),
('00000000-0000-0000-0000-000000001342', '00000000-0000-0000-0000-000000001107', '00000000-0000-0000-0000-000000000561', '00000000-0000-0000-0000-000000000111', NULL, 'BUY', '2026-09-01', 0.0035, 399998, 0, 42),
('00000000-0000-0000-0000-000000001343', '00000000-0000-0000-0000-000000001107', '00000000-0000-0000-0000-000000000562', '00000000-0000-0000-0000-000000000111', NULL, 'SELL', '2026-10-20', 0.1, 12343.3, 0, 43),
('00000000-0000-0000-0000-000000001344', '00000000-0000-0000-0000-000000001107', '00000000-0000-0000-0000-000000000553', '00000000-0000-0000-0000-000000000101', NULL, 'BUY', '2026-11-05', 2, 857.37, 0, 44),
('00000000-0000-0000-0000-000000001345', '00000000-0000-0000-0000-000000001108', '00000000-0000-0000-0000-000000000504', '00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-000000001201', 'BUY', '2026-01-08', 300, 33.5, 7, 45),
('00000000-0000-0000-0000-000000001346', '00000000-0000-0000-0000-000000001108', '00000000-0000-0000-0000-000000000511', '00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-000000001201', 'BUY', '2026-01-08', 400, 24.1, 7.2, 46),
('00000000-0000-0000-0000-000000001347', '00000000-0000-0000-0000-000000001108', '00000000-0000-0000-0000-000000000504', '00000000-0000-0000-0000-000000000102', '00000000-0000-0000-0000-000000001201', 'BUY', '2026-02-05', 100, 35, 3, 47),
('00000000-0000-0000-0000-000000001348', '00000000-0000-0000-0000-000000001108', '00000000-0000-0000-0000-000000000508', '00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-000000001201', 'BUY', '2026-02-19', 100, 47, 3.5, 48),
('00000000-0000-0000-0000-000000001349', '00000000-0000-0000-0000-000000001108', '00000000-0000-0000-0000-000000000504', '00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-000000001202', 'SELL', '2026-06-16', 300, 41, 9, 49),
('00000000-0000-0000-0000-000000001350', '00000000-0000-0000-0000-000000001108', '00000000-0000-0000-0000-000000000504', '00000000-0000-0000-0000-000000000102', '00000000-0000-0000-0000-000000001202', 'SELL', '2026-06-16', 100, 41.1, 3.2, 50),
('00000000-0000-0000-0000-000000001351', '00000000-0000-0000-0000-000000001108', '00000000-0000-0000-0000-000000000511', '00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-000000001202', 'SELL', '2026-06-22', 400, 22, 6, 51),
('00000000-0000-0000-0000-000000001352', '00000000-0000-0000-0000-000000001108', '00000000-0000-0000-0000-000000000504', '00000000-0000-0000-0000-000000000101', NULL, 'BUY', '2026-08-03', 200, 38.5, 4.6, 52),
('00000000-0000-0000-0000-000000001353', '00000000-0000-0000-0000-000000001109', '00000000-0000-0000-0000-000000000532', '00000000-0000-0000-0000-000000000107', NULL, 'BUY', '2026-03-03', 100, 128, 8, 53),
('00000000-0000-0000-0000-000000001354', '00000000-0000-0000-0000-000000001109', '00000000-0000-0000-0000-000000000534', '00000000-0000-0000-0000-000000000107', NULL, 'BUY', '2026-03-03', 200, 95, 6, 54),
('00000000-0000-0000-0000-000000001355', '00000000-0000-0000-0000-000000001109', '00000000-0000-0000-0000-000000000532', '00000000-0000-0000-0000-000000000107', NULL, 'SELL', '2026-07-20', 100, 140, 9, 55),
('00000000-0000-0000-0000-000000001356', '00000000-0000-0000-0000-000000001109', '00000000-0000-0000-0000-000000000532', '00000000-0000-0000-0000-000000000107', NULL, 'BUY', '2026-10-14', 50, 164, 3, 56),
('00000000-0000-0000-0000-000000001357', '00000000-0000-0000-0000-000000001111', '00000000-0000-0000-0000-000000000509', '00000000-0000-0000-0000-000000000106', '00000000-0000-0000-0000-000000001207', 'BUY', '2026-01-15', 2000, 12.4, 8, 57),
('00000000-0000-0000-0000-000000001358', '00000000-0000-0000-0000-000000001111', '00000000-0000-0000-0000-000000000515', '00000000-0000-0000-0000-000000000106', '00000000-0000-0000-0000-000000001207', 'BUY', '2026-01-15', 300, 42, 6, 58),
('00000000-0000-0000-0000-000000001359', '00000000-0000-0000-0000-000000001111', '00000000-0000-0000-0000-000000000509', '00000000-0000-0000-0000-000000000106', NULL, 'SELL', '2026-02-12', 1000, 13.6, 5, 59),
('00000000-0000-0000-0000-000000001360', '00000000-0000-0000-0000-000000001111', '00000000-0000-0000-0000-000000000515', '00000000-0000-0000-0000-000000000106', NULL, 'SELL', '2026-04-23', 300, 34, 4, 60),
('00000000-0000-0000-0000-000000001361', '00000000-0000-0000-0000-000000001111', '00000000-0000-0000-0000-000000000516', '00000000-0000-0000-0000-000000000106', NULL, 'BUY', '2026-06-25', 500, 40, 6, 61),
('00000000-0000-0000-0000-000000001362', '00000000-0000-0000-0000-000000001111', '00000000-0000-0000-0000-000000000509', '00000000-0000-0000-0000-000000000106', NULL, 'SELL', '2026-09-24', 1000, 14.2, 6, 62),
('00000000-0000-0000-0000-000000001363', '00000000-0000-0000-0000-000000001111', '00000000-0000-0000-0000-000000000516', '00000000-0000-0000-0000-000000000106', NULL, 'SELL', '2026-09-24', 500, 43, 6, 63),
('00000000-0000-0000-0000-000000001364', '00000000-0000-0000-0000-000000001112', '00000000-0000-0000-0000-000000000507', '00000000-0000-0000-0000-000000000109', '00000000-0000-0000-0000-000000001208', 'BUY', '2026-05-05', 500, 17.2, 5, 64),
('00000000-0000-0000-0000-000000001365', '00000000-0000-0000-0000-000000001112', '00000000-0000-0000-0000-000000000539', '00000000-0000-0000-0000-000000000109', '00000000-0000-0000-0000-000000001208', 'BUY', '2026-05-05', 200, 70, 4, 65),
('00000000-0000-0000-0000-000000001366', '00000000-0000-0000-0000-000000001112', '00000000-0000-0000-0000-000000000539', '00000000-0000-0000-0000-000000000109', NULL, 'SELL', '2026-06-17', 100, 76, 3, 66),
('00000000-0000-0000-0000-000000001367', '00000000-0000-0000-0000-000000001112', '00000000-0000-0000-0000-000000000507', '00000000-0000-0000-0000-000000000109', NULL, 'SELL', '2026-10-08', 500, 19.8, 8, 67),
('00000000-0000-0000-0000-000000001368', '00000000-0000-0000-0000-000000001112', '00000000-0000-0000-0000-000000000539', '00000000-0000-0000-0000-000000000109', NULL, 'SELL', '2026-10-08', 100, 78, 3, 68);

INSERT INTO portfolio_goals (portfolio_id, type, target_amount, target_month, created_at) VALUES
('00000000-0000-0000-0000-000000001101', 'NET_WORTH', 100000, '2030-12-01', '2026-01-05 08:35:00-03'),
('00000000-0000-0000-0000-000000001101', 'MONTHLY_INCOME', 1000, NULL, '2026-01-05 08:36:00-03'),
('00000000-0000-0000-0000-000000001102', 'MONTHLY_INCOME', 300, '2028-12-01', '2025-02-12 09:15:00-03'),
('00000000-0000-0000-0000-000000001104', 'NET_WORTH', 50000, NULL, '2026-01-10 19:05:00-03'),
('00000000-0000-0000-0000-000000001105', 'MONTHLY_INCOME', 500, '2027-12-01', '2025-12-01 11:05:00-03'),
('00000000-0000-0000-0000-000000001106', 'NET_WORTH', 30000, '2028-06-01', '2026-01-20 22:05:00-03'),
('00000000-0000-0000-0000-000000001107', 'NET_WORTH', 25000, '2027-06-01', '2026-02-01 10:35:00-03'),
('00000000-0000-0000-0000-000000001108', 'NET_WORTH', 80000, '2029-12-01', '2026-01-02 15:05:00-03'),
('00000000-0000-0000-0000-000000001108', 'MONTHLY_INCOME', 400, NULL, '2026-01-02 15:06:00-03'),
('00000000-0000-0000-0000-000000001109', 'NET_WORTH', 500000, '2045-01-01', '2026-03-01 09:10:00-03'),
('00000000-0000-0000-0000-000000001109', 'MONTHLY_INCOME', 3000, '2045-01-01', '2026-03-01 09:11:00-03'),
('00000000-0000-0000-0000-000000001111', 'NET_WORTH', 60000, NULL, '2026-01-12 13:05:00-03');

INSERT INTO price_alerts (id, user_id, asset_id, target_price, direction, created_at, triggered_at, triggered_quote_date) VALUES
('00000000-0000-0000-0000-000000002401', '00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-000000000502', 45, 'BELOW', '2026-11-01 09:00:00-03', '2026-11-10 18:30:00-03', '2026-11-10'),
('00000000-0000-0000-0000-000000002402', '00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-000000000508', 51.65, 'ABOVE', '2026-10-15 20:00:00-03', '2026-11-12 18:30:00-03', '2026-11-12'),
('00000000-0000-0000-0000-000000002403', '00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-000000000525', 140, 'BELOW', '2026-09-20 11:00:00-03', NULL, NULL),
('00000000-0000-0000-0000-000000002404', '00000000-0000-0000-0000-000000001002', '00000000-0000-0000-0000-000000000503', 63, 'ABOVE', '2026-10-29 19:00:00-03', '2026-11-06 18:30:00-03', '2026-11-06'),
('00000000-0000-0000-0000-000000002405', '00000000-0000-0000-0000-000000001002', '00000000-0000-0000-0000-000000000504', 37, 'BELOW', '2026-10-06 08:00:00-03', NULL, NULL),
('00000000-0000-0000-0000-000000002406', '00000000-0000-0000-0000-000000001003', '00000000-0000-0000-0000-000000000524', 8.9, 'BELOW', '2026-10-01 10:00:00-03', '2026-10-30 18:30:00-03', '2026-10-30'),
('00000000-0000-0000-0000-000000002407', '00000000-0000-0000-0000-000000001003', '00000000-0000-0000-0000-000000000527', 170, 'ABOVE', '2026-06-09 09:00:00-03', NULL, NULL),
('00000000-0000-0000-0000-000000002408', '00000000-0000-0000-0000-000000001004', '00000000-0000-0000-0000-000000000538', 100, 'ABOVE', '2026-10-25 21:00:00-03', '2026-11-12 18:30:00-03', '2026-11-12'),
('00000000-0000-0000-0000-000000002409', '00000000-0000-0000-0000-000000001004', '00000000-0000-0000-0000-000000000542', 19.6, 'BELOW', '2026-11-03 22:00:00-03', '2026-11-12 18:30:00-03', '2026-11-12'),
('00000000-0000-0000-0000-000000002410', '00000000-0000-0000-0000-000000001007', '00000000-0000-0000-0000-000000000532', 170, 'ABOVE', '2026-11-05 07:00:00-03', NULL, NULL),
('00000000-0000-0000-0000-000000002411', '00000000-0000-0000-0000-000000001007', '00000000-0000-0000-0000-000000000511', 16, 'BELOW', '2026-10-20 12:00:00-03', '2026-11-12 18:30:00-03', '2026-11-12'),
('00000000-0000-0000-0000-000000002412', '00000000-0000-0000-0000-000000001007', '00000000-0000-0000-0000-000000000517', 46, 'ABOVE', '2026-10-01 12:00:00-03', '2026-10-09 18:30:00-03', '2026-10-09'),
('00000000-0000-0000-0000-000000002413', '00000000-0000-0000-0000-000000001009', '00000000-0000-0000-0000-000000000561', 450000, 'ABOVE', '2026-10-10 10:00:00-03', NULL, NULL);

INSERT INTO quotes (asset_id, quote_date, open, high, low, close, volume, trades_count) VALUES
('00000000-0000-0000-0000-000000000501', '2026-10-30', 59.21, 60.64, 59.16, 60.01, 1350496887, 37408),
('00000000-0000-0000-0000-000000000501', '2026-11-12', 49.24, 51.57, 49.24, 51.05, 604660239, 23955),
('00000000-0000-0000-0000-000000000502', '2026-10-30', 52.45, 53.66, 52.36, 52.71, 3265521701, 77862),
('00000000-0000-0000-0000-000000000502', '2026-11-10', 45.08, 45.69, 44.5, 44.95, 2477047268, 84464),
('00000000-0000-0000-0000-000000000502', '2026-11-12', 43.4, 44.97, 43.23, 44.7, 1687713441, 66978),
('00000000-0000-0000-0000-000000000503', '2026-10-30', 59.44, 62.98, 59.42, 62.02, 2153151338, 61220),
('00000000-0000-0000-0000-000000000503', '2026-11-06', 62.6, 64.28, 62.02, 64.04, 1209216755, 42037),
('00000000-0000-0000-0000-000000000503', '2026-11-12', 63.8, 64.48, 62.93, 63.95, 1060761339, 27721),
('00000000-0000-0000-0000-000000000504', '2026-10-30', 39.2, 39.34, 38.69, 38.69, 1991804592, 77853),
('00000000-0000-0000-0000-000000000504', '2026-11-12', 41.43, 41.95, 41.12, 41.68, 926876662, 35919),
('00000000-0000-0000-0000-000000000505', '2026-10-30', 12.73, 12.73, 12.4, 12.45, 641145566, 54590),
('00000000-0000-0000-0000-000000000505', '2026-11-12', 13.52, 13.57, 13.36, 13.57, 290546181, 38660),
('00000000-0000-0000-0000-000000000506', '2026-10-30', 12.91, 12.93, 12.64, 12.71, 280189167, 27588),
('00000000-0000-0000-0000-000000000506', '2026-11-12', 13.18, 13.35, 12.95, 13.29, 141981860, 13029),
('00000000-0000-0000-0000-000000000507', '2026-10-30', 14, 14.18, 13.81, 13.86, 1209607602, 68548),
('00000000-0000-0000-0000-000000000507', '2026-11-12', 14.2, 14.33, 13.92, 14.32, 880641876, 58509),
('00000000-0000-0000-0000-000000000508', '2026-10-30', 49, 49.66, 48.36, 48.36, 822028790, 50420),
('00000000-0000-0000-0000-000000000508', '2026-11-12', 51.58, 52.04, 51.17, 51.65, 272892192, 15613),
('00000000-0000-0000-0000-000000000509', '2026-10-30', 14.45, 14.74, 14.35, 14.6, 647145191, 46113),
('00000000-0000-0000-0000-000000000509', '2026-11-12', 15.85, 15.92, 15.62, 15.75, 715316582, 42382),
('00000000-0000-0000-0000-000000000510', '2026-10-30', 17.21, 17.25, 16.79, 17.2, 161319565, 18608),
('00000000-0000-0000-0000-000000000510', '2026-11-12', 17.32, 17.95, 17.3, 17.64, 91805080, 10008),
('00000000-0000-0000-0000-000000000511', '2026-10-30', 16.36, 16.75, 16.13, 16.47, 1007019898, 82845),
('00000000-0000-0000-0000-000000000511', '2026-11-12', 15, 15.67, 14.72, 15.48, 2247757830, 48280),
('00000000-0000-0000-0000-000000000512', '2026-10-30', 13.91, 13.91, 13.31, 13.43, 1236861593, 83835),
('00000000-0000-0000-0000-000000000512', '2026-11-12', 14.66, 14.9, 14.47, 14.76, 719087009, 44103),
('00000000-0000-0000-0000-000000000513', '2026-10-30', 49.42, 50.46, 49.35, 50.14, 619209935, 41864),
('00000000-0000-0000-0000-000000000513', '2026-11-12', 53.75, 56.06, 53.75, 56.04, 463477265, 26593),
('00000000-0000-0000-0000-000000000514', '2026-10-30', 47.4, 47.62, 46.5, 47.43, 719690047, 50777),
('00000000-0000-0000-0000-000000000514', '2026-11-12', 48.44, 48.6, 47.07, 47.5, 721380767, 42506),
('00000000-0000-0000-0000-000000000515', '2026-10-30', 28.59, 28.59, 27.63, 27.85, 530923412, 45605),
('00000000-0000-0000-0000-000000000515', '2026-11-12', 30.07, 30.42, 29.05, 29.58, 348325445, 28339),
('00000000-0000-0000-0000-000000000516', '2026-10-30', 26.39, 26.46, 25.91, 26.26, 95325427, 15238),
('00000000-0000-0000-0000-000000000516', '2026-11-12', 26.58, 26.73, 26.15, 26.35, 63352948, 9029),
('00000000-0000-0000-0000-000000000517', '2026-10-09', 45.93, 46.91, 45.74, 46.45, 111175148, 13717),
('00000000-0000-0000-0000-000000000517', '2026-10-30', 39, 39.68, 38.79, 39.59, 127858892, 14660),
('00000000-0000-0000-0000-000000000517', '2026-11-12', 41.6, 41.99, 40.79, 41.57, 190493829, 9634),
('00000000-0000-0000-0000-000000000518', '2026-10-30', 24.47, 24.49, 23.77, 23.94, 81631973, 11919),
('00000000-0000-0000-0000-000000000518', '2026-11-12', 28.9, 28.9, 28.17, 28.39, 233332276, 19311),
('00000000-0000-0000-0000-000000000519', '2026-10-30', 71.3, 71.78, 70.3, 71.49, 638696277, 28182),
('00000000-0000-0000-0000-000000000519', '2026-11-12', 61.1, 63.87, 60.79, 63.3, 409755556, 25399),
('00000000-0000-0000-0000-000000000520', '2026-10-30', 30.21, 31.05, 30.2, 30.7, 170780646, 18668),
('00000000-0000-0000-0000-000000000520', '2026-11-12', 34.25, 34.82, 33.55, 33.62, 228307486, 20771),
('00000000-0000-0000-0000-000000000521', '2026-10-30', 25.28, 25.53, 24.92, 25.13, 381373004, 32577),
('00000000-0000-0000-0000-000000000521', '2026-11-12', 25.05, 25.26, 24.69, 24.97, 101749246, 9063),
('00000000-0000-0000-0000-000000000522', '2026-10-30', 2.23, 2.4, 2.16, 2.33, 119453393, 34016),
('00000000-0000-0000-0000-000000000522', '2026-11-12', 3.02, 3.02, 2.8, 2.85, 192560950, 33676),
('00000000-0000-0000-0000-000000000523', '2026-10-30', 15.18, 15.98, 14.99, 15.22, 241884621, 42885),
('00000000-0000-0000-0000-000000000523', '2026-11-12', 14.54, 14.58, 14.12, 14.26, 101416014, 14267),
('00000000-0000-0000-0000-000000000524', '2026-10-30', 8.94, 8.96, 8.84, 8.88, 31213326.76, 82311),
('00000000-0000-0000-0000-000000000524', '2026-11-12', 8.84, 8.85, 8.61, 8.7, 15916057.01, 53703),
('00000000-0000-0000-0000-000000000525', '2026-10-30', 147, 149.5, 146.45, 149.5, 13848556.27, 12168),
('00000000-0000-0000-0000-000000000525', '2026-11-12', 145.97, 146.1, 145.05, 145.69, 10710341.65, 7861),
('00000000-0000-0000-0000-000000000526', '2026-10-30', 97.48, 97.5, 95.64, 96.8, 26138818.74, 28226),
('00000000-0000-0000-0000-000000000526', '2026-11-12', 91.79, 91.79, 89.29, 89.51, 24044775.78, 28523),
('00000000-0000-0000-0000-000000000527', '2026-10-30', 149.6, 150.64, 148.31, 150.5, 6481473.56, 5900),
('00000000-0000-0000-0000-000000000527', '2026-11-12', 147.82, 148, 146.25, 146.25, 4984950.5, 3466),
('00000000-0000-0000-0000-000000000528', '2026-10-30', 98.79, 99.92, 97.56, 99.2, 7409512.45, 8647),
('00000000-0000-0000-0000-000000000528', '2026-11-12', 98.8, 99, 97.75, 98.01, 5894019.73, 7012),
('00000000-0000-0000-0000-000000000529', '2026-10-30', 97.55, 98.1, 96.7, 97.92, 22350480.13, 22212),
('00000000-0000-0000-0000-000000000529', '2026-11-12', 98.4, 98.4, 97.43, 97.9, 15154786.43, 15409),
('00000000-0000-0000-0000-000000000530', '2026-10-30', 112.95, 114, 112, 114, 7020753.33, 6815),
('00000000-0000-0000-0000-000000000530', '2026-11-12', 115.99, 115.99, 114.32, 114.74, 4854189.76, 6751),
('00000000-0000-0000-0000-000000000531', '2026-10-30', 104.48, 104.98, 104.02, 104.98, 26818218.31, 23057),
('00000000-0000-0000-0000-000000000531', '2026-11-12', 103.94, 104.32, 103.05, 103.45, 27888208.17, 23007),
('00000000-0000-0000-0000-000000000532', '2026-10-30', 164.88, 166.44, 164.21, 165.4, 1591118786.25, 53998),
('00000000-0000-0000-0000-000000000532', '2026-11-12', 167.82, 169.16, 167.38, 168.55, 368520931.49, 42174),
('00000000-0000-0000-0000-000000000533', '2026-10-30', 469.48, 470.34, 463.67, 466.5, 102507951.12, 9052),
('00000000-0000-0000-0000-000000000533', '2026-11-12', 479.3, 487.39, 478.51, 483.8, 134213750.22, 21313),
('00000000-0000-0000-0000-000000000534', '2026-10-30', 92, 93.1, 90.39, 92.15, 475404232.46, 42747),
('00000000-0000-0000-0000-000000000534', '2026-11-12', 99.39, 100.5, 98.27, 99.05, 474279640.73, 23635),
('00000000-0000-0000-0000-000000000535', '2026-10-30', 54.44, 54.49, 53.34, 53.81, 12916153.5, 3088),
('00000000-0000-0000-0000-000000000535', '2026-11-12', 51.26, 52.27, 50.38, 51.06, 16804856.87, 5639),
('00000000-0000-0000-0000-000000000536', '2026-10-30', 173.12, 174.69, 172.3, 173.7, 195756921.19, 6795),
('00000000-0000-0000-0000-000000000536', '2026-11-12', 176.88, 177.46, 175.68, 176.97, 54900022.28, 5680),
('00000000-0000-0000-0000-000000000537', '2026-10-30', 119.35, 120.5, 118.87, 119.74, 74907061.77, 6066),
('00000000-0000-0000-0000-000000000537', '2026-11-12', 122.7, 122.74, 121.3, 122.59, 41065204.95, 8518),
('00000000-0000-0000-0000-000000000538', '2026-10-30', 93.71, 94.6, 93.37, 93.86, 34914898.81, 1422),
('00000000-0000-0000-0000-000000000538', '2026-11-12', 99.61, 100.85, 99.6, 100.12, 37772892.44, 1399),
('00000000-0000-0000-0000-000000000539', '2026-10-30', 119.49, 119.7, 116.32, 118.27, 46286074.98, 2772),
('00000000-0000-0000-0000-000000000539', '2026-11-12', 121.75, 124.43, 121, 122.78, 55001540.22, 2558),
('00000000-0000-0000-0000-000000000540', '2026-10-30', 61.63, 65.6, 61.27, 65.6, 70958486.21, 5600),
('00000000-0000-0000-0000-000000000540', '2026-11-12', 74.45, 76.82, 73.88, 75.24, 44494012.95, 4106),
('00000000-0000-0000-0000-000000000541', '2026-10-30', 127.02, 128, 126.11, 127.5, 97244478.16, 11909),
('00000000-0000-0000-0000-000000000541', '2026-11-12', 136.99, 142.45, 135.81, 140.44, 79292993.3, 7783),
('00000000-0000-0000-0000-000000000542', '2026-10-30', 23.63, 23.66, 22.81, 23.33, 81906694.41, 11434),
('00000000-0000-0000-0000-000000000542', '2026-11-12', 18.8, 19.63, 17.41, 19.53, 1422976031.67, 42633),
('00000000-0000-0000-0000-000000000543', '2026-10-30', 67.1, 68.15, 65.76, 67.81, 65987110.01, 2457),
('00000000-0000-0000-0000-000000000543', '2026-11-12', 67.73, 70.75, 67.51, 69.91, 79230801.97, 2492),
('00000000-0000-0000-0000-000000000544', '2026-10-30', 119.2, 121.18, 118.3, 119.78, 26238521.17, 1884),
('00000000-0000-0000-0000-000000000544', '2026-11-12', 124.8, 126.66, 124.34, 124.97, 25546206.71, 1634),
('00000000-0000-0000-0000-000000000545', '2026-10-30', 187.86, 187.86, 182.61, 183.5, 14782661.79, 864),
('00000000-0000-0000-0000-000000000545', '2026-11-12', 191.63, 194.89, 191.63, 194.2, 3253833.92, 615),
('00000000-0000-0000-0000-000000000546', '2026-10-30', 134.76, 134.76, 118.57, 121.37, 178966891.57, 21711),
('00000000-0000-0000-0000-000000000546', '2026-11-12', 147.5, 150, 144.21, 146.3, 122141783.09, 22793),
('00000000-0000-0000-0000-000000000547', '2026-10-30', 65.7, 68.45, 64.7, 67.55, 168300513.92, 14718),
('00000000-0000-0000-0000-000000000547', '2026-11-12', 68.5, 69.4, 62.93, 66.22, 269878438.71, 42618),
('00000000-0000-0000-0000-000000000548', '2026-10-30', 8.89, 8.89, 8.09, 8.09, 114435.22, 120),
('00000000-0000-0000-0000-000000000548', '2026-11-12', 11.35, 11.4, 10, 10, 111119.53, 67),
('00000000-0000-0000-0000-000000000549', '2026-10-30', 67.13, 67.13, 66.57, 66.57, 1409.17, 2);

INSERT INTO received_income (id, income_distribution_id, portfolio_id, broker_id, base_quantity, gross_amount, withheld_tax, received_at) VALUES
('00000000-0000-0000-0000-000000001401', '00000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000001101', '00000000-0000-0000-0000-000000000101', 150, 46.97, 8.22, '2026-05-20'),
('00000000-0000-0000-0000-000000001402', '00000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000001101', '00000000-0000-0000-0000-000000000101', 150, 46.97, 8.22, '2026-06-22'),
('00000000-0000-0000-0000-000000001403', '00000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000001101', '00000000-0000-0000-0000-000000000101', 150, 52.57, 9.2, '2026-08-20'),
('00000000-0000-0000-0000-000000001404', '00000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000001104', '00000000-0000-0000-0000-000000000104', 400, 140.19, 24.53, '2026-08-20'),
('00000000-0000-0000-0000-000000001405', '00000000-0000-0000-0000-000000000007', '00000000-0000-0000-0000-000000001101', '00000000-0000-0000-0000-000000000101', 150, 52.57, 9.2, '2026-09-21'),
('00000000-0000-0000-0000-000000001406', '00000000-0000-0000-0000-000000000007', '00000000-0000-0000-0000-000000001104', '00000000-0000-0000-0000-000000000104', 400, 140.19, 24.53, '2026-09-21'),
('00000000-0000-0000-0000-000000001407', '00000000-0000-0000-0000-000000000013', '00000000-0000-0000-0000-000000001102', '00000000-0000-0000-0000-000000000101', 100, 29.73, 5.2, '2026-09-15'),
('00000000-0000-0000-0000-000000001408', '00000000-0000-0000-0000-000000000013', '00000000-0000-0000-0000-000000001102', '00000000-0000-0000-0000-000000000105', 100, 29.73, 5.2, '2026-09-15'),
('00000000-0000-0000-0000-000000001409', '00000000-0000-0000-0000-000000000014', '00000000-0000-0000-0000-000000001102', '00000000-0000-0000-0000-000000000101', 100, 34.69, 6.07, '2026-09-15'),
('00000000-0000-0000-0000-000000001410', '00000000-0000-0000-0000-000000000014', '00000000-0000-0000-0000-000000001102', '00000000-0000-0000-0000-000000000105', 100, 34.69, 6.07, '2026-09-15'),
('00000000-0000-0000-0000-000000001411', '00000000-0000-0000-0000-000000000014', '00000000-0000-0000-0000-000000001112', '00000000-0000-0000-0000-000000000109', 500, 173.45, 30.35, '2026-09-15'),
('00000000-0000-0000-0000-000000001412', '00000000-0000-0000-0000-000000000017', '00000000-0000-0000-0000-000000001102', '00000000-0000-0000-0000-000000000103', 20, 22, 0, '2026-02-13'),
('00000000-0000-0000-0000-000000001413', '00000000-0000-0000-0000-000000000017', '00000000-0000-0000-0000-000000001105', '00000000-0000-0000-0000-000000000103', 50, 55, 0, '2026-02-13'),
('00000000-0000-0000-0000-000000001414', '00000000-0000-0000-0000-000000000018', '00000000-0000-0000-0000-000000001102', '00000000-0000-0000-0000-000000000103', 20, 22, 0, '2026-03-13'),
('00000000-0000-0000-0000-000000001415', '00000000-0000-0000-0000-000000000018', '00000000-0000-0000-0000-000000001105', '00000000-0000-0000-0000-000000000103', 50, 55, 0, '2026-03-13'),
('00000000-0000-0000-0000-000000001416', '00000000-0000-0000-0000-000000000019', '00000000-0000-0000-0000-000000001102', '00000000-0000-0000-0000-000000000103', 20, 22, 0, '2026-04-15'),
('00000000-0000-0000-0000-000000001417', '00000000-0000-0000-0000-000000000019', '00000000-0000-0000-0000-000000001105', '00000000-0000-0000-0000-000000000103', 50, 55, 0, '2026-04-15'),
('00000000-0000-0000-0000-000000001418', '00000000-0000-0000-0000-000000000020', '00000000-0000-0000-0000-000000001102', '00000000-0000-0000-0000-000000000103', 20, 22, 0, '2026-05-15'),
('00000000-0000-0000-0000-000000001419', '00000000-0000-0000-0000-000000000020', '00000000-0000-0000-0000-000000001105', '00000000-0000-0000-0000-000000000103', 50, 55, 0, '2026-05-15'),
('00000000-0000-0000-0000-000000001420', '00000000-0000-0000-0000-000000000021', '00000000-0000-0000-0000-000000001102', '00000000-0000-0000-0000-000000000103', 20, 22, 0, '2026-06-15'),
('00000000-0000-0000-0000-000000001421', '00000000-0000-0000-0000-000000000021', '00000000-0000-0000-0000-000000001105', '00000000-0000-0000-0000-000000000103', 50, 55, 0, '2026-06-15'),
('00000000-0000-0000-0000-000000001422', '00000000-0000-0000-0000-000000000022', '00000000-0000-0000-0000-000000001102', '00000000-0000-0000-0000-000000000103', 20, 22, 0, '2026-07-14'),
('00000000-0000-0000-0000-000000001423', '00000000-0000-0000-0000-000000000022', '00000000-0000-0000-0000-000000001105', '00000000-0000-0000-0000-000000000103', 50, 55, 0, '2026-07-14'),
('00000000-0000-0000-0000-000000001424', '00000000-0000-0000-0000-000000000023', '00000000-0000-0000-0000-000000001102', '00000000-0000-0000-0000-000000000103', 20, 23.4, 0, '2026-08-14'),
('00000000-0000-0000-0000-000000001425', '00000000-0000-0000-0000-000000000023', '00000000-0000-0000-0000-000000001105', '00000000-0000-0000-0000-000000000103', 50, 58.5, 0, '2026-08-14'),
('00000000-0000-0000-0000-000000001426', '00000000-0000-0000-0000-000000000024', '00000000-0000-0000-0000-000000001102', '00000000-0000-0000-0000-000000000103', 20, 23.4, 0, '2026-09-15'),
('00000000-0000-0000-0000-000000001427', '00000000-0000-0000-0000-000000000024', '00000000-0000-0000-0000-000000001105', '00000000-0000-0000-0000-000000000103', 50, 58.5, 0, '2026-09-15'),
('00000000-0000-0000-0000-000000001428', '00000000-0000-0000-0000-000000000025', '00000000-0000-0000-0000-000000001102', '00000000-0000-0000-0000-000000000103', 20, 23.4, 0, '2026-10-15'),
('00000000-0000-0000-0000-000000001429', '00000000-0000-0000-0000-000000000025', '00000000-0000-0000-0000-000000001105', '00000000-0000-0000-0000-000000000103', 50, 58.5, 0, '2026-10-15');

INSERT INTO saved_screens (id, user_id, sort_indicator_id, name, asset_type, sort_direction) VALUES
('00000000-0000-0000-0000-000000002501', '00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-000000002301', 'Ações baratas', 'STOCK', 'ASC'),
('00000000-0000-0000-0000-000000002502', '00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-000000002313', 'FIIs de renda', 'FII', 'DESC'),
('00000000-0000-0000-0000-000000002503', '00000000-0000-0000-0000-000000001007', '00000000-0000-0000-0000-000000002303', 'Dividendos altos', 'STOCK', 'DESC'),
('00000000-0000-0000-0000-000000002504', '00000000-0000-0000-0000-000000001007', '00000000-0000-0000-0000-000000002309', 'Rentáveis e pouco endividadas', 'STOCK', 'DESC'),
('00000000-0000-0000-0000-000000002505', '00000000-0000-0000-0000-000000001007', '00000000-0000-0000-0000-000000002314', 'FIIs descontados', 'FII', 'ASC'),
('00000000-0000-0000-0000-000000002506', '00000000-0000-0000-0000-000000001002', NULL, 'Valor', 'STOCK', 'ASC'),
('00000000-0000-0000-0000-000000002507', '00000000-0000-0000-0000-000000001003', '00000000-0000-0000-0000-000000002315', 'Vacância baixa', 'FII', 'ASC'),
('00000000-0000-0000-0000-000000002508', '00000000-0000-0000-0000-000000001004', NULL, 'Lucro por ação', 'STOCK', 'DESC'),
('00000000-0000-0000-0000-000000002509', '00000000-0000-0000-0000-000000001009', '00000000-0000-0000-0000-000000002302', 'Bancos', 'STOCK', 'ASC'),
('00000000-0000-0000-0000-000000002511', '00000000-0000-0000-0000-000000001010', '00000000-0000-0000-0000-000000002307', 'Margem alta', 'STOCK', 'DESC');

INSERT INTO screen_criteria (saved_screen_id, indicator_id, min_value, max_value) VALUES
('00000000-0000-0000-0000-000000002501', '00000000-0000-0000-0000-000000002301', NULL, 10),
('00000000-0000-0000-0000-000000002501', '00000000-0000-0000-0000-000000002302', NULL, 1.5),
('00000000-0000-0000-0000-000000002502', '00000000-0000-0000-0000-000000002313', 0.08, NULL),
('00000000-0000-0000-0000-000000002502', '00000000-0000-0000-0000-000000002314', NULL, 1.05),
('00000000-0000-0000-0000-000000002503', '00000000-0000-0000-0000-000000002303', 0.06, NULL),
('00000000-0000-0000-0000-000000002504', '00000000-0000-0000-0000-000000002309', 0.15, NULL),
('00000000-0000-0000-0000-000000002504', '00000000-0000-0000-0000-000000002311', NULL, 2),
('00000000-0000-0000-0000-000000002505', '00000000-0000-0000-0000-000000002314', NULL, 0.95),
('00000000-0000-0000-0000-000000002505', '00000000-0000-0000-0000-000000002315', NULL, 0.1),
('00000000-0000-0000-0000-000000002506', '00000000-0000-0000-0000-000000002301', 0, 8),
('00000000-0000-0000-0000-000000002507', '00000000-0000-0000-0000-000000002315', NULL, 0.05),
('00000000-0000-0000-0000-000000002508', '00000000-0000-0000-0000-000000002305', 1, NULL),
('00000000-0000-0000-0000-000000002509', '00000000-0000-0000-0000-000000002302', NULL, 1.2),
('00000000-0000-0000-0000-000000002509', '00000000-0000-0000-0000-000000002309', 0.12, NULL),
('00000000-0000-0000-0000-000000002511', '00000000-0000-0000-0000-000000002307', 0.2, NULL);

INSERT INTO statement_lines (financial_statement_id, scope, account_code, account_description, value) VALUES
('00000000-0000-0000-0000-000000001801', 'INDIVIDUAL', '1', 'Ativo Total', 1592566000000),
('00000000-0000-0000-0000-000000001801', 'CONSOLIDATED', '1', 'Ativo Total', 1223389000000),
('00000000-0000-0000-0000-000000001801', 'CONSOLIDATED', '3.01', 'Receita de Venda de Bens e/ou Serviços', 497549000000),
('00000000-0000-0000-0000-000000001801', 'CONSOLIDATED', '3.11', 'Lucro/Prejuízo Consolidado do Período', 110605000000),
('00000000-0000-0000-0000-000000001802', 'INDIVIDUAL', '1', 'Ativo Total', 1865604850000),
('00000000-0000-0000-0000-000000001802', 'CONSOLIDATED', '1', 'Ativo Total', 2330327216000),
('00000000-0000-0000-0000-000000001802', 'CONSOLIDATED', '3.01', 'Receitas de Intermediação Financeira', 270183106000),
('00000000-0000-0000-0000-000000001802', 'CONSOLIDATED', '3.11', 'Lucro ou Prejuízo Líquido Consolidado do Período', 23924636000),
('00000000-0000-0000-0000-000000001803', 'INDIVIDUAL', '1', 'Ativo Total', 22689918000),
('00000000-0000-0000-0000-000000001803', 'CONSOLIDATED', '1', 'Ativo Total', 42645030000),
('00000000-0000-0000-0000-000000001803', 'CONSOLIDATED', '3.01', 'Receita de Venda de Bens e/ou Serviços', 40804110000),
('00000000-0000-0000-0000-000000001803', 'CONSOLIDATED', '3.11', 'Lucro/Prejuízo Consolidado do Período', 6775958000),
('00000000-0000-0000-0000-000000001804', 'INDIVIDUAL', '1', 'Ativo Total', 56261343000),
('00000000-0000-0000-0000-000000001804', 'CONSOLIDATED', '1', 'Ativo Total', 63796777000),
('00000000-0000-0000-0000-000000001804', 'CONSOLIDATED', '3.01', 'Receita de Venda de Bens e/ou Serviços', 20697507000),
('00000000-0000-0000-0000-000000001804', 'CONSOLIDATED', '3.11', 'Lucro/Prejuízo Consolidado do Período', 1678211000),
('00000000-0000-0000-0000-000000001805', 'INDIVIDUAL', '1', 'Ativo Total', 2414775306000),
('00000000-0000-0000-0000-000000001805', 'CONSOLIDATED', '1', 'Ativo Total', 2455143253000),
('00000000-0000-0000-0000-000000001805', 'CONSOLIDATED', '3.01', 'Receitas de Intermediação Financeira', 319462104000),
('00000000-0000-0000-0000-000000001805', 'CONSOLIDATED', '3.11', 'Lucro ou Prejuízo Líquido Consolidado do Período', 16781938000),
('00000000-0000-0000-0000-000000001806', 'INDIVIDUAL', '1', 'Ativo Total', 48850175000),
('00000000-0000-0000-0000-000000001806', 'CONSOLIDATED', '1', 'Ativo Total', 48487647000),
('00000000-0000-0000-0000-000000001806', 'CONSOLIDATED', '3.01', 'Receita de Venda de Bens e/ou Serviços', 11121545000),
('00000000-0000-0000-0000-000000001806', 'CONSOLIDATED', '3.11', 'Lucro/Prejuízo Consolidado do Período', 4586872000),
('00000000-0000-0000-0000-000000001807', 'INDIVIDUAL', '1', 'Ativo Total', 163908054000),
('00000000-0000-0000-0000-000000001807', 'CONSOLIDATED', '1', 'Ativo Total', 167935519000),
('00000000-0000-0000-0000-000000001807', 'CONSOLIDATED', '3.01', 'Receita de Venda de Bens e/ou Serviços', 50115679000),
('00000000-0000-0000-0000-000000001807', 'CONSOLIDATED', '3.11', 'Lucro/Prejuízo Consolidado do Período', 13437687000),
('00000000-0000-0000-0000-000000001808', 'INDIVIDUAL', '1', 'Ativo Total', 69605003000),
('00000000-0000-0000-0000-000000001808', 'CONSOLIDATED', '1', 'Ativo Total', 85566576000),
('00000000-0000-0000-0000-000000001808', 'CONSOLIDATED', '3.01', 'Receita de Venda de Bens e/ou Serviços', 41781588000),
('00000000-0000-0000-0000-000000001808', 'CONSOLIDATED', '3.11', 'Lucro/Prejuízo Consolidado do Período', 1870470000),
('00000000-0000-0000-0000-000000001809', 'INDIVIDUAL', '1', 'Ativo Total', 1639874000000),
('00000000-0000-0000-0000-000000001809', 'CONSOLIDATED', '1', 'Ativo Total', 1279019000000),
('00000000-0000-0000-0000-000000001809', 'CONSOLIDATED', '3.01', 'Receita de Venda de Bens e/ou Serviços', 293216000000),
('00000000-0000-0000-0000-000000001809', 'CONSOLIDATED', '3.11', 'Lucro/Prejuízo Consolidado do Período', 85256000000),
('00000000-0000-0000-0000-000000001810', 'INDIVIDUAL', '1', 'Ativo Total', 24914890000),
('00000000-0000-0000-0000-000000001810', 'CONSOLIDATED', '1', 'Ativo Total', 46666431000),
('00000000-0000-0000-0000-000000001810', 'CONSOLIDATED', '3.01', 'Receita de Venda de Bens e/ou Serviços', 19611868000),
('00000000-0000-0000-0000-000000001810', 'CONSOLIDATED', '3.11', 'Lucro/Prejuízo Consolidado do Período', 3226245000),
('00000000-0000-0000-0000-000000001811', 'INDIVIDUAL', '1', 'Ativo Total', 1974637832000),
('00000000-0000-0000-0000-000000001811', 'CONSOLIDATED', '1', 'Ativo Total', 2468826550000),
('00000000-0000-0000-0000-000000001811', 'CONSOLIDATED', '3.01', 'Receitas de Intermediação Financeira', 155209600000),
('00000000-0000-0000-0000-000000001811', 'CONSOLIDATED', '3.11', 'Lucro ou Prejuízo Líquido Consolidado do Período', 12476353000);

INSERT INTO target_allocations (portfolio_id, asset_class, target_percent) VALUES
('00000000-0000-0000-0000-000000001101', 'STOCK', 0.4),
('00000000-0000-0000-0000-000000001101', 'FII', 0.2),
('00000000-0000-0000-0000-000000001101', 'ETF', 0.15),
('00000000-0000-0000-0000-000000001101', 'BDR', 0.05),
('00000000-0000-0000-0000-000000001101', 'FIXED_INCOME', 0.15),
('00000000-0000-0000-0000-000000001101', 'CRYPTO', 0.05),
('00000000-0000-0000-0000-000000001107', 'FIXED_INCOME', 0.8),
('00000000-0000-0000-0000-000000001107', 'CRYPTO', 0.2),
('00000000-0000-0000-0000-000000001108', 'STOCK', 0.7),
('00000000-0000-0000-0000-000000001108', 'ETF', 0.1),
('00000000-0000-0000-0000-000000001108', 'FIXED_INCOME', 0.2),
('00000000-0000-0000-0000-000000001108', 'CRYPTO', 0),
('00000000-0000-0000-0000-000000001109', 'STOCK', 0.3),
('00000000-0000-0000-0000-000000001109', 'ETF', 0.5),
('00000000-0000-0000-0000-000000001109', 'FIXED_INCOME', 0.2);

INSERT INTO tax_categories (id, code, name, revenue_code) VALUES
('00000000-0000-0000-0000-000000001501', 'COMMON_STOCK', 'Operações comuns com ações no mercado à vista', '6015'),
('00000000-0000-0000-0000-000000001502', 'COMMON_OTHER', 'Operações comuns com ETF, BDR e demais ativos', '6015'),
('00000000-0000-0000-0000-000000001503', 'DAY_TRADE', 'Operações day trade', '6015'),
('00000000-0000-0000-0000-000000001504', 'FII', 'Alienação de cotas de fundos imobiliários', '6015');

INSERT INTO tax_assessments (id, user_id, darf_id, tax_category_id, reference_month, total_sales, net_result, loss_offset, closed_at) VALUES
('00000000-0000-0000-0000-000000001601', '00000000-0000-0000-0000-000000001002', '00000000-0000-0000-0000-000000001701', '00000000-0000-0000-0000-000000001501', '2026-03-01', 28960, 4539, 0, '2026-04-05 20:00:00-03'),
('00000000-0000-0000-0000-000000001602', '00000000-0000-0000-0000-000000001002', NULL, '00000000-0000-0000-0000-000000001501', '2026-07-01', 16200, -2415.4, 0, '2026-08-05 20:00:00-03'),
('00000000-0000-0000-0000-000000001603', '00000000-0000-0000-0000-000000001002', '00000000-0000-0000-0000-000000001702', '00000000-0000-0000-0000-000000001501', '2026-09-01', 27360, 2696.5, 2415.4, '2026-10-05 20:00:00-03'),
('00000000-0000-0000-0000-000000001604', '00000000-0000-0000-0000-000000001003', '00000000-0000-0000-0000-000000001703', '00000000-0000-0000-0000-000000001504', '2026-02-01', 2955, 42, 0, '2026-03-05 20:00:00-03'),
('00000000-0000-0000-0000-000000001605', '00000000-0000-0000-0000-000000001003', '00000000-0000-0000-0000-000000001703', '00000000-0000-0000-0000-000000001504', '2026-04-01', 2940, 27, 0, '2026-05-05 20:00:00-03'),
('00000000-0000-0000-0000-000000001606', '00000000-0000-0000-0000-000000001001', NULL, '00000000-0000-0000-0000-000000001501', '2026-02-01', 1862, 412.8, 0, '2026-03-05 20:00:00-03'),
('00000000-0000-0000-0000-000000001607', '00000000-0000-0000-0000-000000001001', NULL, '00000000-0000-0000-0000-000000001504', '2026-05-01', 494, -12.4, 0, '2026-06-05 20:00:00-03'),
('00000000-0000-0000-0000-000000001608', '00000000-0000-0000-0000-000000001001', NULL, '00000000-0000-0000-0000-000000001501', '2026-06-01', 1900, 293.47, 0, '2026-07-05 20:00:00-03'),
('00000000-0000-0000-0000-000000001609', '00000000-0000-0000-0000-000000001004', '00000000-0000-0000-0000-000000001704', '00000000-0000-0000-0000-000000001502', '2026-02-01', 7900, 295.1, 0, '2026-03-05 20:00:00-03'),
('00000000-0000-0000-0000-000000001610', '00000000-0000-0000-0000-000000001004', NULL, '00000000-0000-0000-0000-000000001502', '2026-05-01', 16500, -2109, 0, '2026-06-05 20:00:00-03'),
('00000000-0000-0000-0000-000000001611', '00000000-0000-0000-0000-000000001004', '00000000-0000-0000-0000-000000001705', '00000000-0000-0000-0000-000000001502', '2026-08-01', 16000, 3989, 2109, '2026-09-05 20:00:00-03'),
('00000000-0000-0000-0000-000000001612', '00000000-0000-0000-0000-000000001006', '00000000-0000-0000-0000-000000001706', '00000000-0000-0000-0000-000000001501', '2026-06-01', 25210, 1984.6, 0, '2026-07-05 20:00:00-03'),
('00000000-0000-0000-0000-000000001613', '00000000-0000-0000-0000-000000001008', '00000000-0000-0000-0000-000000001707', '00000000-0000-0000-0000-000000001502', '2026-07-01', 14000, 1183, 0, '2026-08-05 20:00:00-03'),
('00000000-0000-0000-0000-000000001614', '00000000-0000-0000-0000-000000001009', NULL, '00000000-0000-0000-0000-000000001501', '2026-02-01', 13600, 1191, 0, '2026-03-05 20:00:00-03'),
('00000000-0000-0000-0000-000000001615', '00000000-0000-0000-0000-000000001009', NULL, '00000000-0000-0000-0000-000000001501', '2026-04-01', 10200, -2410, 0, '2026-05-05 20:00:00-03'),
('00000000-0000-0000-0000-000000001616', '00000000-0000-0000-0000-000000001009', '00000000-0000-0000-0000-000000001708', '00000000-0000-0000-0000-000000001501', '2026-09-01', 35700, 3278, 2410, '2026-10-05 20:00:00-03'),
('00000000-0000-0000-0000-000000001617', '00000000-0000-0000-0000-000000001010', '00000000-0000-0000-0000-000000001709', '00000000-0000-0000-0000-000000001502', '2026-06-01', 7600, 595, 0, '2026-07-05 20:00:00-03'),
('00000000-0000-0000-0000-000000001618', '00000000-0000-0000-0000-000000001010', '00000000-0000-0000-0000-000000001710', '00000000-0000-0000-0000-000000001502', '2026-10-01', 7800, 795, 0, '2026-11-05 20:00:00-03'),
('00000000-0000-0000-0000-000000001619', '00000000-0000-0000-0000-000000001010', NULL, '00000000-0000-0000-0000-000000001501', '2026-10-01', 9900, 1287, 0, '2026-11-05 20:00:00-03');

INSERT INTO tax_rules (tax_category_id, effective_from, rate, sales_exemption_limit) VALUES
('00000000-0000-0000-0000-000000001501', '2005-01-01', 0.15, 20000),
('00000000-0000-0000-0000-000000001502', '2005-01-01', 0.15, NULL),
('00000000-0000-0000-0000-000000001503', '2005-01-01', 0.2, NULL),
('00000000-0000-0000-0000-000000001504', '2005-01-01', 0.2, NULL);

INSERT INTO watchlist_items (user_id, asset_id, added_at) VALUES
('00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-000000000503', '2026-02-02 10:00:00-03'),
('00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-000000000504', '2026-02-02 10:01:00-03'),
('00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-000000000527', '2026-09-05 08:40:00-03'),
('00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-000000000533', '2026-06-10 21:15:00-03'),
('00000000-0000-0000-0000-000000001002', '00000000-0000-0000-0000-000000000511', '2026-04-01 18:00:00-03'),
('00000000-0000-0000-0000-000000001002', '00000000-0000-0000-0000-000000000512', '2026-04-01 18:01:00-03'),
('00000000-0000-0000-0000-000000001003', '00000000-0000-0000-0000-000000000526', '2026-01-15 09:30:00-03'),
('00000000-0000-0000-0000-000000001007', '00000000-0000-0000-0000-000000000502', '2026-09-14 19:40:00-03'),
('00000000-0000-0000-0000-000000001007', '00000000-0000-0000-0000-000000000508', '2026-09-14 19:41:00-03'),
('00000000-0000-0000-0000-000000001007', '00000000-0000-0000-0000-000000000527', '2026-09-15 07:30:00-03'),
('00000000-0000-0000-0000-000000001007', '00000000-0000-0000-0000-000000000538', '2026-09-20 22:10:00-03'),
('00000000-0000-0000-0000-000000001007', '00000000-0000-0000-0000-000000000556', '2026-10-02 12:05:00-03'),
('00000000-0000-0000-0000-000000001007', '00000000-0000-0000-0000-000000000561', '2026-10-02 12:00:00-03');

-- A próxima operação continua a numeração das inseridas acima.
SELECT setval('operations_sequence_seq', (SELECT max(sequence) FROM operations));
