const express = require('express');
const session = require('express-session');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config();
const app = express();

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(session({
    secret: process.env.SESSION_SECRET || 'fallback-secret',
    resave: false,
    saveUninitialized: false,
    cookie: { maxAge: 1000 * 60 * 60 * 12 }
}));

const BACKEND_URL = process.env.BACKEND_API_URL || 'http://localhost:5000';

// Global helper for fetch requests to the backend API
async function apiRequest(endpoint, method = 'GET', body = null) {
    const options = { method, headers: { 'Content-Type': 'application/json' } };
    if (body) options.body = JSON.stringify(body);
    const res = await fetch(`${BACKEND_URL}${endpoint}`, options);
    return res.json();
}

const reqLogin = (req, res, next) => { if (!req.session.userId) return res.redirect('/login'); next(); };
const reqHome = (req, res, next) => { if (req.session.userId) return res.redirect('/shop'); next(); };

// Health Check Endpoint for Front Load Balancer (FLB) Target Groups
app.get('/health', (req, res) => res.status(200).send("OK"));

app.get('/', (req, res) => res.redirect('/shop'));

app.get('/register', reqHome, (req, res) => res.render('register', { error: null }));
app.post('/register', reqHome, async (req, res) => {
    const data = await apiRequest('/api/auth/register', 'POST', req.body);
    if (data.error) return res.render('register', { error: data.error });
    res.redirect('/login');
});

app.get('/login', reqHome, (req, res) => res.render('login', { error: null }));
app.post('/login', reqHome, async (req, res) => {
    const data = await apiRequest('/api/auth/login', 'POST', req.body);
    if (data.error) return res.render('login', { error: data.error });
    
    req.session.userId = data.user.id;
    req.session.username = data.user.username;
    res.redirect('/shop');
});

app.get('/logout', (req, res) => { req.session.destroy(() => res.redirect('/login')); });

app.get('/shop', reqLogin, async (req, res) => {
    const products = await apiRequest('/api/products');
    res.render('shop', { username: req.session.username, products });
});

app.post('/cart/add', reqLogin, async (req, res) => {
    await apiRequest('/api/cart/add', 'POST', { userId: req.session.userId, productId: req.body.productId });
    res.redirect('/cart');
});

app.get('/cart', reqLogin, async (req, res) => {
    const data = await apiRequest(`/api/cart/${req.session.userId}`);
    const total = (data.items || []).reduce((sum, item) => sum + (item.price * item.quantity), 0);
    res.render('cart', { cartItems: data.items || [], total, user: data.user || {} });
});

app.post('/cart/checkout', reqLogin, async (req, res) => {
    const data = await apiRequest('/api/cart/checkout', 'POST', { userId: req.session.userId });
    if (data.error) return res.status(500).send(`Checkout engine fault: ${data.error}`);
    res.send(`<h1>Order Placed! ID: #${data.orderId}</h1><p><a href="/shop">Return to Shop</a></p>`);
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Frontend presentation container active on port ${PORT}`));