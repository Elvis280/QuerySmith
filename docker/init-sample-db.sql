-- Sample e-commerce schema for testing QuerySmith
CREATE TABLE customers (
    id SERIAL PRIMARY KEY,
    full_name VARCHAR(120) NOT NULL,
    email VARCHAR(150) UNIQUE NOT NULL,
    country VARCHAR(80) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE products (
    id SERIAL PRIMARY KEY,
    name VARCHAR(150) NOT NULL,
    category VARCHAR(80) NOT NULL,
    price NUMERIC(10, 2) NOT NULL,
    stock_quantity INT NOT NULL DEFAULT 0
);

CREATE TABLE orders (
    id SERIAL PRIMARY KEY,
    customer_id INT NOT NULL REFERENCES customers(id),
    order_date TIMESTAMP NOT NULL DEFAULT NOW(),
    status VARCHAR(40) NOT NULL,
    total_amount NUMERIC(10, 2) NOT NULL
);

CREATE TABLE order_items (
    id SERIAL PRIMARY KEY,
    order_id INT NOT NULL REFERENCES orders(id),
    product_id INT NOT NULL REFERENCES products(id),
    quantity INT NOT NULL,
    unit_price NUMERIC(10, 2) NOT NULL
);

INSERT INTO customers (full_name, email, country) VALUES
('Aarav Sharma', 'aarav@example.com', 'India'),
('Maya Lin', 'maya@example.com', 'Singapore'),
('Liam O''Connor', 'liam@example.com', 'Ireland'),
('Sofia Garcia', 'sofia@example.com', 'Spain'),
('Noah Kim', 'noah@example.com', 'South Korea');

INSERT INTO products (name, category, price, stock_quantity) VALUES
('Mechanical Keyboard', 'Electronics', 129.99, 45),
('USB-C Hub', 'Electronics', 49.50, 120),
('Ergonomic Chair', 'Furniture', 349.00, 15),
('Desk Lamp', 'Furniture', 39.99, 80),
('Noise Cancelling Headphones', 'Audio', 249.00, 30);

INSERT INTO orders (customer_id, order_date, status, total_amount) VALUES
(1, NOW() - INTERVAL '30 days', 'completed', 179.49),
(2, NOW() - INTERVAL '20 days', 'completed', 349.00),
(1, NOW() - INTERVAL '10 days', 'completed', 249.00),
(3, NOW() - INTERVAL '5 days', 'pending', 89.49),
(4, NOW() - INTERVAL '2 days', 'completed', 388.99),
(5, NOW() - INTERVAL '1 day', 'shipped', 129.99);

INSERT INTO order_items (order_id, product_id, quantity, unit_price) VALUES
(1, 1, 1, 129.99),
(1, 2, 1, 49.50),
(2, 3, 1, 349.00),
(3, 5, 1, 249.00),
(4, 2, 1, 49.50),
(4, 4, 1, 39.99),
(5, 3, 1, 349.00),
(5, 4, 1, 39.99),
(6, 1, 1, 129.99);
