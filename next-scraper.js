const puppeteer = require('puppeteer');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

const TARGET_URL = 'https://tesfatravels.com/';
const OUTPUT_DIR = path.join(__dirname, 'tesfa_site');

(async () => {
    console.log(`🚀 Launching Next.js Deep Scraper for: ${TARGET_URL}`);
    
    const browser = await puppeteer.launch({ 
        headless: "new",
        args: ['--no-sandbox', '--disable-setuid-sandbox']
    });
    const page = await browser.newPage();

    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');

    page.on('response', async (response) => {
        const urlObj = new URL(response.url());
        
        if (urlObj.origin !== new URL(TARGET_URL).origin) return;

        let filePath = urlObj.pathname;
        if (filePath === '/' || filePath === '') {
            filePath = '/index.html';
        } else if (!path.extname(filePath)) {
            filePath += '.html';
        }

        const absolutePath = path.join(OUTPUT_DIR, filePath);
        const directoryPath = path.dirname(absolutePath);

        if (!fs.existsSync(directoryPath)) {
            fs.mkdirSync(directoryPath, { recursive: true });
        }

        try {
            // Attempt standard Puppeteer buffer extraction
            const buffer = await response.buffer();
            fs.writeFileSync(absolutePath, buffer);
            console.log(`✅ Saved: ${filePath}`);

        } catch (error) {
            // If Chrome evicts the file for being too big, catch it and bypass Chrome!
            if (error.message.includes('evicted from inspector cache') || error.message.includes('No data found')) {
                console.log(`⚠️ Buffer full! Bypassing Chrome to manually download: ${filePath}`);
                
                try {
                    // Fallback to native Node fetch
                    const fetchResponse = await fetch(urlObj.href);
                    const arrayBuffer = await fetchResponse.arrayBuffer();
                    fs.writeFileSync(absolutePath, Buffer.from(arrayBuffer));
                    console.log(`✅ Saved (Manual Fallback): ${filePath}`);
                } catch (fallbackError) {
                    console.error(`❌ Failed manual download for ${filePath}: ${fallbackError.message}`);
                }
            } else if (!error.message.includes('Could not load body')) {
                console.error(`❌ Failed to save ${filePath}: ${error.message}`);
            }
        }
    });

    console.log('🌐 Loading page and waiting for Next.js hydration...');
    
    // CHANGED: timeout is set to 0 (infinite), and it waits for networkidle2 (allows up to 2 background connections)
    await page.goto(TARGET_URL, { waitUntil: 'networkidle2', timeout: 0 });

    console.log('📜 Scrolling page to trigger lazy loads...');
    await page.evaluate(async () => {
        await new Promise((resolve) => {
            let totalHeight = 0;
            const distance = 100;
            const timer = setInterval(() => {
                const scrollHeight = document.body.scrollHeight;
                window.scrollBy(0, distance);
                totalHeight += distance;
                if (totalHeight >= scrollHeight) {
                    clearInterval(timer);
                    resolve();
                }
            }, 100);
        });
    });

    await new Promise(r => setTimeout(r, 3000));
    await browser.close();
    console.log(`\n🎉 Scraping complete! Site saved to: ${OUTPUT_DIR}`);
})();