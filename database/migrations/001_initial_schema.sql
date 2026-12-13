-- OBRS migration 001: initial schema (MySQL 8 / MariaDB 10.5+, InnoDB, utf8mb4)
-- Third normal form; users, listings and orders are never physically deleted (status change only).

CREATE TABLE IF NOT EXISTS users (
  id                INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  full_name         VARCHAR(100)  NOT NULL,
  email             VARCHAR(150)  NOT NULL,
  mobile            VARCHAR(20)   NOT NULL,
  password_hash     VARCHAR(100)  NOT NULL,
  role              ENUM('user','admin') NOT NULL DEFAULT 'user',
  status            ENUM('pending','active','suspended') NOT NULL DEFAULT 'pending',
  verification_token VARCHAR(64)  NULL,
  token_expires_at  DATETIME      NULL,
  created_at        DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_users_email (email),
  UNIQUE KEY uq_users_mobile (mobile),
  KEY idx_users_token (verification_token)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS categories (
  id        INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name      VARCHAR(80) NOT NULL,
  is_active TINYINT(1)  NOT NULL DEFAULT 1,
  UNIQUE KEY uq_categories_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS listings (
  id               INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  seller_id        INT UNSIGNED NOT NULL,
  category_id      INT UNSIGNED NOT NULL,
  isbn             VARCHAR(17)  NULL,
  title            VARCHAR(200) NOT NULL,
  author           VARCHAR(150) NOT NULL,
  publisher        VARCHAR(150) NULL,
  edition          VARCHAR(40)  NULL,
  language         VARCHAR(30)  NOT NULL DEFAULT 'English',
  condition_grade  ENUM('New','Like New','Good','Acceptable') NOT NULL,
  price            DECIMAL(10,2) NOT NULL,
  quantity         INT NOT NULL,
  description      TEXT NULL,
  photo_path       VARCHAR(255) NULL,
  status           ENUM('pending','active','rejected','unpublished','sold_out','removed') NOT NULL DEFAULT 'pending',
  rejection_reason VARCHAR(255) NULL,
  created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_listings_seller   FOREIGN KEY (seller_id)   REFERENCES users(id),
  CONSTRAINT fk_listings_category FOREIGN KEY (category_id) REFERENCES categories(id),
  CONSTRAINT ck_listings_price    CHECK (price > 0),
  CONSTRAINT ck_listings_quantity CHECK (quantity >= 0),
  KEY idx_listings_status (status),
  KEY idx_listings_seller (seller_id),
  KEY idx_listings_category (category_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS cart_items (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id    INT UNSIGNED NOT NULL,
  listing_id INT UNSIGNED NOT NULL,
  quantity   INT NOT NULL,
  added_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_cart_user_listing (user_id, listing_id),
  CONSTRAINT fk_cart_user    FOREIGN KEY (user_id)    REFERENCES users(id),
  CONSTRAINT fk_cart_listing FOREIGN KEY (listing_id) REFERENCES listings(id),
  CONSTRAINT ck_cart_quantity CHECK (quantity >= 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS addresses (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id    INT UNSIGNED NOT NULL,
  recipient  VARCHAR(100) NOT NULL,
  phone      VARCHAR(20)  NOT NULL,
  street     VARCHAR(200) NOT NULL,
  city       VARCHAR(80)  NOT NULL,
  governorate VARCHAR(80) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_addresses_user FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- One checkout groups the per-seller orders created by a single "Place order" action.
CREATE TABLE IF NOT EXISTS checkouts (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  buyer_id       INT UNSIGNED NOT NULL,
  address_id     INT UNSIGNED NOT NULL,
  payment_method ENUM('card','cod') NOT NULL,
  total_amount   DECIMAL(10,2) NOT NULL,
  gateway_ref    VARCHAR(40) NULL,
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_checkouts_gateway_ref (gateway_ref),
  CONSTRAINT fk_checkouts_buyer   FOREIGN KEY (buyer_id)   REFERENCES users(id),
  CONSTRAINT fk_checkouts_address FOREIGN KEY (address_id) REFERENCES addresses(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS orders (
  id               INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  checkout_id      INT UNSIGNED NOT NULL,
  buyer_id         INT UNSIGNED NOT NULL,
  seller_id        INT UNSIGNED NOT NULL,
  status           ENUM('placed','confirmed','shipped','completed','cancelled') NOT NULL DEFAULT 'placed',
  subtotal         DECIMAL(10,2) NOT NULL,
  delivery_fee     DECIMAL(10,2) NOT NULL,
  total            DECIMAL(10,2) NOT NULL,
  courier_name     VARCHAR(60) NULL,
  tracking_number  VARCHAR(40) NULL,
  cancel_reason    VARCHAR(255) NULL,
  cancelled_by     ENUM('buyer','seller','system') NULL,
  placed_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  confirm_deadline DATETIME NULL,
  confirmed_at     DATETIME NULL,
  shipped_at       DATETIME NULL,
  delivered_at     DATETIME NULL,
  cancelled_at     DATETIME NULL,
  CONSTRAINT fk_orders_checkout FOREIGN KEY (checkout_id) REFERENCES checkouts(id),
  CONSTRAINT fk_orders_buyer    FOREIGN KEY (buyer_id)    REFERENCES users(id),
  CONSTRAINT fk_orders_seller   FOREIGN KEY (seller_id)   REFERENCES users(id),
  KEY idx_orders_buyer (buyer_id),
  KEY idx_orders_seller (seller_id),
  KEY idx_orders_status_deadline (status, confirm_deadline)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS order_items (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_id    INT UNSIGNED NOT NULL,
  listing_id  INT UNSIGNED NOT NULL,
  title       VARCHAR(200) NOT NULL,   -- snapshot of the title at purchase time
  unit_price  DECIMAL(10,2) NOT NULL,  -- snapshot of the price at purchase time
  quantity    INT NOT NULL,
  CONSTRAINT fk_items_order   FOREIGN KEY (order_id)   REFERENCES orders(id),
  CONSTRAINT fk_items_listing FOREIGN KEY (listing_id) REFERENCES listings(id),
  CONSTRAINT ck_items_quantity CHECK (quantity >= 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- One payment record per order. Card numbers are NEVER stored (only status and gateway reference).
CREATE TABLE IF NOT EXISTS payments (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_id   INT UNSIGNED NOT NULL,
  method     ENUM('card','cod') NOT NULL,
  amount     DECIMAL(10,2) NOT NULL,
  status     ENUM('pending','paid','failed','refunded','cod_pending','cod_collected') NOT NULL,
  refund_ref VARCHAR(40) NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_payments_order (order_id),
  CONSTRAINT fk_payments_order FOREIGN KEY (order_id) REFERENCES orders(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Outbox of e-mails produced by the notification observer (SMTP is not configured in the academic build).
CREATE TABLE IF NOT EXISTS email_log (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  recipient  VARCHAR(150) NOT NULL,
  subject    VARCHAR(200) NOT NULL,
  body       TEXT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_email_recipient (recipient)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS activity_log (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  event_name VARCHAR(60)  NOT NULL,
  actor_id   INT UNSIGNED NULL,
  details    VARCHAR(255) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
