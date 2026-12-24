-- Optional, private missing fields. Each field is filled once under the ingestion lock.
-- The original evidence and each batch receipt remain immutable.
CREATE TABLE /*_*/eql_eoz_details (
  eod_observation BIGINT UNSIGNED NOT NULL,
  eod_fields BLOB NOT NULL,
  eod_batches BLOB NOT NULL,
  PRIMARY KEY (eod_observation)
) ENGINE=InnoDB DEFAULT CHARSET=binary;
