const express = require('express');
const mysql = require('mysql2');
const bcrypt = require('bcryptjs');
const dotenv = require('dotenv');

dotenv.config();
const app = express();
app.use(express.json());

const pool = mysql.createPool({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    port: process.env.DB_PORT || 3306,
    waitForConnections: true,
    connectionLimit: 10
}).promise();

// Log Activity Utility
async function logActivity(userId, serviceName, servicePath, activityType, note) {
    try {
        await pool.query(
            `INSERT INTO service_activity (user_id, service_name, service_path, activity_type, note) VALUES (?, ?, ?, ?, ?)`,
            [userId, serviceName, servicePath, activityType, note]
        );
    } catch (err) { console.error("Logger fault:", err); }
}

const mockProducts = [
    { id: 'p1', name: 'Premium Cloud Compute Instance', price: 49.99, desc: 'High memory virtual server allocation.', img: 'https://images.unsplash.com/photo-1600132806370-bf17e65e942f?w=400' },
    { id: 'p2', name: 'Serverless Managed DB Container', price: 29.99, desc: 'Auto-scaling relational engine layer.', img: 'https://images.unsplash.com/photo-1544383835-bda2bc66a55d?w=400' },
    { id: 'p3', name: 'Global Edge Delivery CDN', price: 15.50, desc: 'Ultra-low latency content caching assets.', img: 'https://images.unsplash.com/photo-1558494949-ef010cbdcc31?w=400' }
];

// Health Check API endpoint for your Backend Load Balancer (BLB) Target Group
app.get('/health', (req, res) => res.status(200).json({ status: "UP", tier: "Backend API" }));

// Auth Router Endpoints
app.post('/api/auth/register', async (req, res) => {
    const { username, full_name, email, password, phone, address } = req.body;
    try {
        const hashedPassword = await bcrypt.hash(password, 10);
        await pool.query(
            `INSERT INTO users (username, full_name, email, password, phone, address) VALUES (?, ?, ?, ?, ?, ?)`,
            [username, full_name, email, hashedPassword, phone, address]
        );
        return res.status(201).json({ success: true });
    } catch (err) {
        return res.status(400).json({ error: 'Username or email metadata collisions.' });
    }
});

app.post('/api/auth/login', async (req, res) => {
    const { username, password } = req.body;
    try {
        const [users] = await pool.query('SELECT * FROM users WHERE username = ?', [username]);
        if (users.length === 0) return res.status(401).json({ error: 'Invalid user parameters.' });
        
        const user = users[0];
        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) return res.status(401).json({ error: 'Invalid password structure matching.' });

        await logActivity(user.id, 'Authentication Engine', '/login', 'login', 'User signed in via API cluster');
        return res.json({ success: true, user: { id: user.id, username: user.username } });
    } catch (err) {
        return res.status(500).json({ error: 'Database pipeline system failure' });
    }
});

// Catalog Service Engine
app.get('/api/products', (req, res) => res.json(mockProducts));

// Cart Management System
app.get('/api/cart/:userId', async (req, res) => {
    try {
        const [items] = await pool.query('SELECT * FROM cart_items WHERE user_id = ?', [req.params.userId]);
        const [user] = await pool.query('SELECT * FROM users WHERE id = ?', [req.params.userId]);
        return res.json({ items, user: user[0] || {} });
    } catch (err) { return res.status(500).json({ error: err.message }); }
});

app.post('/api/cart/add', async (req, res) => {
    const { userId, productId } = req.body;
    const item = mockProducts.find(p => p.id === productId);
    if (!item) return res.status(404).json({ error: 'Item not found' });
    try {
        await pool.query(`
            INSERT INTO cart_items (user_id, product_id, product_name, product_image, product_description, price, quantity)
            VALUES (?, ?, ?, ?, ?, ?, 1) ON DUPLICATE KEY UPDATE quantity = quantity + 1
        `, [userId, item.id, item.name, item.img, item.desc, item.price]);
        return res.json({ success: true });
    } catch (err) { return res.status(500).json({ error: err.message }); }
});

// Transaction Checkout Flow Engine
app.post('/api/cart/checkout', async (req, res) => {
    const { userId } = req.body;
    try {
        const [cartItems] = await pool.query('SELECT * FROM cart_items WHERE user_id = ?', [userId]);
        if (cartItems.length === 0) return res.status(400).json({ error: 'Empty transaction scope' });

        const totalAmount = cartItems.reduce((sum, i) => sum + (i.price * i.quantity), 0);
        const [userRows] = await pool.query('SELECT * FROM users WHERE id = ?', [userId]);
        const user = userRows[0];

        const [orderRes] = await pool.query(`
            INSERT INTO orders (user_id, shipping_name, shipping_email, shipping_address, shipping_phone, total_amount, status)
            VALUES (?, ?, ?, ?, ?, ?, 'placed')
        `, [userId, user.full_name || user.username, user.email, user.address || 'EC2 Subnet Infrastructure Default', user.phone || '0000', totalAmount]);

        const orderId = orderRes.insertId;

        for (let item of cartItems) {
            await pool.query(`
                INSERT INTO order_items (order_id, product_id, product_name, product_image, price, quantity)
                VALUES (?, ?, ?, ?, ?, ?)
            `, [orderId, item.product_id, item.product_name, item.product_image, item.price, item.quantity]);
        }

        await pool.query(`
            INSERT INTO payments (user_id, order_id, payment_type, payment_method, amount, status, transaction_reference)
            VALUES (?, ?, 'payment', 'BLB LoadBalancer Card Gateway', ?, 'paid', ?)
        `, [userId, orderId, totalAmount, `TXN-AWS-${Date.now()}`]);

        await pool.query('DELETE FROM cart_items WHERE user_id = ?', [userId]);
        await logActivity(userId, 'Checkout Core API', '/checkout', 'purchase', `Processed Order ID #${orderId}`);

        return res.json({ success: true, orderId });
    } catch (err) { return res.status(500).json({ error: err.message }); }
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`API Layer execution streaming on port ${PORT}`));