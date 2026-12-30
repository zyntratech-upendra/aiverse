const express = require('express');
const router = express.Router();
const connectDB = require('../config/db');
const Event = require('../models/Event');

router.get('/sitemap.xml', async (req, res) => {
  try {
    await connectDB();
    const frontendUrl = 'https://aiversevitb.in';
    
    // Static Routes (public indexable pages only; /login is disallowed in robots.txt)
    const staticRoutes = [
      '',
      '/events',
      '/gallery',
      '/team',
      '/contact',
      '/certificate'
    ];

    // Fetch active events from DB
    const events = await Event.find({ status: { $ne: 'Draft' } }).select('_id updatedAt').lean();

    // Build the XML
    let xml = `<?xml version="1.0" encoding="UTF-8"?>\n`;
    xml += `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n`;

    // Add static routes
    staticRoutes.forEach((route) => {
      xml += `  <url>\n`;
      xml += `    <loc>${frontendUrl}${route}</loc>\n`;
      xml += `    <changefreq>${route === '' || route === '/events' ? 'daily' : 'weekly'}</changefreq>\n`;
      xml += `    <priority>${route === '' ? '1.0' : route === '/events' ? '0.9' : '0.8'}</priority>\n`;
      xml += `  </url>\n`;
    });

    // Add dynamic event routes
    events.forEach((event) => {
      xml += `  <url>\n`;
      xml += `    <loc>${frontendUrl}/events/${event._id}</loc>\n`;
      if (event.updatedAt) {
        const d = new Date(event.updatedAt);
        if (!Number.isNaN(d.getTime())) {
          xml += `    <lastmod>${d.toISOString()}</lastmod>\n`;
        }
      }
      xml += `    <changefreq>daily</changefreq>\n`;
      xml += `    <priority>0.9</priority>\n`;
      xml += `  </url>\n`;
    });

    xml += `</urlset>`;

    res.header('Content-Type', 'application/xml');
    res.send(xml);
  } catch (error) {
    console.error('Error generating sitemap:', error);
    res.status(500).send('Error generating sitemap');
  }
});

module.exports = router;
