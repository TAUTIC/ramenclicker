// Import required modules
const express = require('express');
const expressEjsLayout = require('express-ejs-layouts');
const path = require('path');
const ejs = require('ejs');
const morgan = require('morgan');

// Create an instance of Express
const app = express();
app.use(expressEjsLayout);

// Use morgan to log requests to the console
app.use(morgan('dev'));

// Set the view engine to EJS
app.set('view engine', 'ejs');

// use ejs layout
app.set('layout', 'layout');

// Set the path for static files
app.use(express.static(path.join(__dirname, 'public')));

// Define routes
app.get('/', (req, res) => {
    res.render('index');
});

// Start the server
app.listen(3000, () => {
    console.log('Server is running on port 3000');
});
