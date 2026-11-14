var util = require('util'),
    exec = require('child_process').exec;
    var archiver = require('../archiver')
    var fs = require('fs');
    var path = require('path');

module.exports=(io,data)=>{

// download all website assets 
/**
 * wget --mirror --convert-links --adjust-extension --page-requisites 
 * --no-parent http://example.org
 * --mirror – Makes (among other things) the download recursive.
 * --convert-links – convert all the links (also to stuff like CSS stylesheets) to relative, so it will be suitable for offline viewing.
 * --adjust-extension – Adds suitable extensions to filenames (html or css) depending on their content-type.
 * --page-requisites – Download things like CSS style-sheets and images required to properly display the page offline.
 * --no-parent – When recurring do not ascend to the parent directory. It useful for restricting the download to only a portion of the site.
 */
let website ="";
const child = exec(`wget --mirror --convert-links --adjust-extension --page-requisites --no-parent --no-if-modified-since --execute robots=off --user-agent="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36" ${data.website}`);

// read stdout from the current child.
child.stderr.on("data",(response)=>{
    const responseText = response.toString();

    if(!website)
    {
        const resolvingMatch = responseText.match(/Resolving\s+([^\s]+)\s+\(/);
        if (resolvingMatch && resolvingMatch[1]) {
            website = resolvingMatch[1];
        }
    }
    io.emit(data.token,{progress:responseText})
})

child.stderr.on('close',(response)=>{
    const websiteFolder = website || getWebsiteFolderName(data.website);

    if (!websiteFolder) {
        io.emit(data.token, { progress: "Unable to determine downloaded website folder." });
        return;
    }

    io.emit(data.token,{progress:"Fixing links..."})
    const fixChild = exec(`node ${path.join(__dirname, '../fix-links.js')} ${websiteFolder}`);
    fixChild.stderr.on('data', (d) => io.emit(data.token, { progress: d.toString() }));
    fixChild.on('close', () => {
        io.emit(data.token,{progress:"Converting"})
        archiver(websiteFolder,io,data)
    });
})

// Handle process termination and cleanup
child.on('exit', (code, signal) => {
    if (signal === 'SIGTERM') {
        console.log('Process terminated');
        removePartiallyDownloadedFiles(website);
    }
});

function removePartiallyDownloadedFiles(website) {
    const directory = path.join(__dirname, '../', website);
    fs.rmdir(directory, { recursive: true }, (err) => {
        if (err) {
            console.error(`Error while removing partially downloaded files: ${err.message}`);
        } else {
            console.log('Partially downloaded files removed successfully');
        }
    });
}

function getWebsiteFolderName(websiteUrl) {
    try {
        const normalizedUrl = /^https?:\/\//i.test(websiteUrl) ? websiteUrl : `http://${websiteUrl}`;
        const parsedUrl = new URL(normalizedUrl);
        return parsedUrl.port ? `${parsedUrl.hostname}:${parsedUrl.port}` : parsedUrl.hostname;
    } catch (error) {
        return "";
    }
}
}
