-- Fingerprint-only notarizations: the browser hashes the file and only the hash is recorded,
-- so there is no stored original and no R2 object key.

alter table public.documents alter column storage_key drop not null;

comment on column public.documents.storage_key is
  'R2 object key of the stored original; null for fingerprint-only notarizations (nothing uploaded).';
