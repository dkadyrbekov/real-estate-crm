-- Только локальная база. Токен ссылки владельца: local-owner-setup
insert into private.owner_setup (token_hash) values ('37d3067f1032e619e1fd85857334e07995c6258556341957b7b8b0ae36ac74f3') on conflict do nothing;
