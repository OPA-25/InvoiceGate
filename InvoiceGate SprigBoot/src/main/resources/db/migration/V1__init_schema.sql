CREATE TABLE IF NOT EXISTS users (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    email VARCHAR(180) NOT NULL UNIQUE,
    password VARCHAR(255) NOT NULL,
    role VARCHAR(40) NOT NULL DEFAULT 'CLERK',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS invoices (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    vendor_name VARCHAR(255),
    vendor_name_normalized VARCHAR(255),
    vendor_address TEXT,
    vendor_email VARCHAR(180),
    vendor_phone VARCHAR(60),
    tax_registration_number VARCHAR(100),
    invoice_number VARCHAR(120),
    invoice_number_normalized VARCHAR(120),
    invoice_date DATE,
    due_date DATE,
    purchase_order_number VARCHAR(120),
    currency VARCHAR(16),
    subtotal DECIMAL(15, 2),
    discount DECIMAL(15, 2),
    tax_amount DECIMAL(15, 2),
    total_amount DECIMAL(15, 2),
    amount_due DECIMAL(15, 2),
    original_file_name VARCHAR(255) NOT NULL,
    stored_file_name VARCHAR(255) NOT NULL,
    content_type VARCHAR(100) NOT NULL,
    file_size BIGINT NOT NULL,
    file_sha256 VARCHAR(64),
    raw_extracted_text LONGTEXT,
    raw_ai_json LONGTEXT,
    extraction_mode VARCHAR(40),
    extraction_confidence DECIMAL(5, 4),
    extraction_warnings TEXT,
    missing_fields TEXT,
    field_confidence_json TEXT,
    extraction_status VARCHAR(40) NOT NULL DEFAULT 'PENDING',
    verification_status VARCHAR(40) NOT NULL DEFAULT 'NOT_VERIFIED',
    approval_status VARCHAR(40) NOT NULL DEFAULT 'PENDING',
    uploaded_by VARCHAR(120),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_invoices_vendor_norm (vendor_name_normalized),
    INDEX idx_invoices_number_norm (invoice_number_normalized),
    INDEX idx_invoices_status (approval_status, extraction_status, verification_status),
    INDEX idx_invoices_date (invoice_date),
    INDEX idx_invoices_created (created_at),
    INDEX idx_invoices_sha256 (file_sha256)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS invoice_items (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    invoice_id BIGINT NOT NULL,
    line_order INT NOT NULL DEFAULT 0,
    description VARCHAR(500) NOT NULL,
    quantity DECIMAL(15, 4),
    unit_price DECIMAL(15, 4),
    tax_rate DECIMAL(7, 4),
    tax_amount DECIMAL(15, 2),
    total_amount DECIMAL(15, 2),
    CONSTRAINT fk_invoice_items_invoice FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE,
    INDEX idx_invoice_items_invoice (invoice_id)
);

CREATE TABLE IF NOT EXISTS verification_results (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    invoice_id BIGINT NOT NULL,
    check_type VARCHAR(60) NOT NULL,
    severity VARCHAR(20) NOT NULL DEFAULT 'INFO',
    status VARCHAR(30) NOT NULL,
    message TEXT NOT NULL,
    expected_value VARCHAR(255),
    actual_value VARCHAR(255),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_verification_invoice FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE,
    INDEX idx_verification_invoice (invoice_id),
    INDEX idx_verification_status (status)
);

CREATE TABLE IF NOT EXISTS duplicate_matches (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    invoice_id BIGINT NOT NULL,
    matched_invoice_id BIGINT NOT NULL,
    match_reason VARCHAR(255) NOT NULL,
    confidence_score DECIMAL(5, 4) NOT NULL,
    resolution_status VARCHAR(40) NOT NULL DEFAULT 'OPEN',
    resolved_by VARCHAR(120),
    resolution_notes TEXT,
    resolved_at TIMESTAMP NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_dup_invoice FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE,
    CONSTRAINT fk_dup_matched FOREIGN KEY (matched_invoice_id) REFERENCES invoices(id) ON DELETE CASCADE,
    INDEX idx_dup_status (resolution_status),
    INDEX idx_dup_pair (invoice_id, matched_invoice_id)
);

CREATE TABLE IF NOT EXISTS invoice_reviews (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    invoice_id BIGINT NOT NULL,
    reviewer_id BIGINT NULL,
    reviewer_name VARCHAR(120) NOT NULL,
    action VARCHAR(40) NOT NULL,
    comments TEXT,
    override_reason TEXT,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_reviews_invoice FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE,
    CONSTRAINT fk_reviews_user FOREIGN KEY (reviewer_id) REFERENCES users(id) ON DELETE SET NULL,
    INDEX idx_reviews_invoice (invoice_id)
);

CREATE TABLE IF NOT EXISTS invoice_field_history (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    invoice_id BIGINT NOT NULL,
    field_name VARCHAR(120) NOT NULL,
    original_value TEXT,
    corrected_value TEXT,
    changed_by VARCHAR(120) NOT NULL,
    changed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_history_invoice FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE,
    INDEX idx_history_invoice (invoice_id)
);

CREATE TABLE IF NOT EXISTS activity_logs (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    invoice_id BIGINT NULL,
    user_id BIGINT NULL,
    actor_name VARCHAR(120),
    activity_type VARCHAR(60) NOT NULL,
    description TEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_activity_invoice FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE SET NULL,
    CONSTRAINT fk_activity_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
    INDEX idx_activity_created (created_at),
    INDEX idx_activity_invoice (invoice_id)
);
