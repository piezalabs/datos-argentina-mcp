CREATE TABLE IF NOT EXISTS link_clicks (
  day TEXT NOT NULL,
  channel TEXT NOT NULL,
  product TEXT NOT NULL,
  path TEXT NOT NULL,
  country TEXT NOT NULL,
  visitor TEXT NOT NULL,
  clicks INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, channel, product, path, country, visitor)
);
