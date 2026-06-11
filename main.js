const { app, BrowserWindow, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const { startServer } = require('./server'); 
let mainWindow = null;

function copyInitialDatabase(sourcePath, destPath) {
    if (!fs.existsSync(destPath)) {
        try {
            
            const packagedDbPath = path.join(process.resourcesPath, 'resume.db');
            
            if (fs.existsSync(packagedDbPath)) {
                console.log('Copying initial DB from resources to user data.');
                fs.copyFileSync(packagedDbPath, destPath);
            } else {
                
                console.log('No packaged DB found. SQLite will create a new one.');
            }
        } catch (error) {
            console.error("Failed to copy initial database:", error);
            
            dialog.showErrorBox('Database Error', 'Could not initialize the database file.');
            app.quit();
        }
    } else {
        console.log('Database already exists in user data. Skipping copy.');
    }
}


/* ----------------------------------------------------
 * 🏃 Function: Start Backend Logic
 * ----------------------------------------------------*/
function setupBackend() {
    
    const DB_PATH = path.join(app.getPath('userData'), 'resume.db');
    console.log("Database File Path (Writeable):", DB_PATH);
    copyInitialDatabase(path.join(__dirname, 'resume.db'), DB_PATH);
    startServer(DB_PATH);
}
function createMainWindow() {

 if (mainWindow) return;

mainWindow = new BrowserWindow({
 width: 1200,
 height: 800,
 webPreferences: { 
 contextIsolation: true,
 nodeIntegration: false
 } 
 });
 mainWindow.webContents.openDevTools();
 
 const indexPath = app.isPackaged
 ? path.join(process.resourcesPath,"app", "dist", "resumeapp", "index.html")
: path.join(__dirname, "dist", "resumeapp", "index.html");

console.log("UI Path:", indexPath);

 if (fs.existsSync(indexPath)) {
 
 mainWindow.loadFile(indexPath); 
 } else {
 
 const errorHtml = `
 <h2 style='color:red;'>UI NOT FOUND</h2>
 <p>Please ensure you have run <code>ng build --prod</code> and that your path is correct: <code>${indexPath}</code></p>
 `;
 mainWindow.loadURL("data:text/html," + errorHtml);
 }
    if (app.isPackaged) {
       
        mainWindow.webContents.on('will-navigate', (event, url) => {
            
            if (url !== mainWindow.webContents.getURL()) {
                event.preventDefault();
                console.warn('Blocked external navigation attempt.');
            }
        });

        mainWindow.webContents.on('did-fail-load', (event, errorCode, errorDescription) => {
             
            if (errorCode === -3 || errorDescription === 'net::ERR_FILE_NOT_FOUND') {
                event.preventDefault();
                console.warn('Blocked history navigation error (ran out of file history).');
            }
        });
    }
    
mainWindow.on("closed", () => {
 mainWindow = null;
 });
}

app.whenReady().then(() => {
    
    setupBackend(); 
    createMainWindow(); 
});

app.on("window-all-closed", () => { 
    if (process.platform !== "darwin") app.quit();
});