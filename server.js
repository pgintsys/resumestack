// server.js

// ----------------------------------------------------
// 1. MODULES AND SETUP
// ----------------------------------------------------
const express = require('express');
const cors = require('cors');
const sqlite3 = require('sqlite3').verbose();
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const os = require('os'); 

const app = express();
const PORT = 3000;
function normalizeKey(key) {
    return key.toLowerCase().replace(/[^a-z]/g, ''); 
}

// 2. DATABASE CONFIGURATION
// ----------------------------------------------------
// Determine the permanent, writable location for the database
const userDataPath = path.join(os.homedir(), 'AppData', 'Roaming', 'Resumesys'); 
const dbPath = path.join(userDataPath, 'resume.db');

// Ensure the directory exists
if (!fs.existsSync(userDataPath)) {
    fs.mkdirSync(userDataPath, { recursive: true });
    console.log(`INFO: Created AppData directory: ${userDataPath}`);
}

let db = null; 

// Function to start the server and initialize the database
function startServer(dbPath) {
    db = new sqlite3.Database(dbPath, (err) => {
        if (err) {
            console.error('❌ Error connecting to database:', err.message);
            return;
        }
        console.log(`✅ Connected to SQLite database at: ${dbPath}`);

        // Create the table with the new resumeFilePath column if it doesn't exist
        db.run(`
            CREATE TABLE IF NOT EXISTS resumes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT, 
                email TEXT UNIQUE, 
                jobTitle TEXT, 
                experience TEXT,
                skills TEXT, 
                phone TEXT, 
                currentSalary TEXT, 
                expectedSalary TEXT,
                appliedPosition TEXT, 
                nationality TEXT,
                resumeFilePath TEXT  
            )
        `, (err) => {
            if (err) {
                console.error("❌ Table creation error:", err.message);
            } else {
                console.log("✅ Database table 'resumes' ensured.");
            }
        });

        // Start Express server after DB connection is successful
        app.listen(PORT, () => {
            console.log(`🚀 Local API running at http://localhost:${PORT}`);
        });
    });
}

// ----------------------------------------------------
// 3. FILE UPLOAD (MULTER) CONFIGURATION
// ----------------------------------------------------
// Define the directory where resume files will be stored (same persistent location)
const uploadDir = path.join(userDataPath, 'uploads'); 
if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        // Safety check to ensure the directory exists before attempting to write
        if (!fs.existsSync(uploadDir)) {
             try {
                fs.mkdirSync(uploadDir, { recursive: true });
                console.log(`INFO: Created missing upload directory: ${uploadDir}`);
            } catch (error) {
                console.error(`❌ FATAL: Failed to create upload directory ${uploadDir}:`, error);
                return cb(new Error(`Failed to create directory: ${uploadDir}`), null);
            }
        }
        // DEBUGGING: Log the path Multer is targeting
        console.log(`DEBUG: Multer saving file to: ${uploadDir}`); 
        cb(null, uploadDir); 
    },
    filename: (req, file, cb) => {
        // Create unique filename: resumeFile-timestamp-random.ext
        const extension = path.extname(file.originalname);
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, 'resumeFile-' + uniqueSuffix + extension);
    }
});

const upload = multer({ storage: storage });

// ----------------------------------------------------
// 4. MIDDLEWARE
// ----------------------------------------------------
app.use(cors());
app.use(express.json()); // For handling application/json data (PUT requests)

// ----------------------------------------------------
// 5. API ROUTES
// ----------------------------------------------------

// POST: Submit New Resume (Handles file and metadata insertion)
app.post('/api/resumes', upload.single('resumeFile'), (req, res) => {
    if (!db) return res.status(500).json({ message: "Database not initialized." });

    const { name, email, jobTitle, experience, skills, phone, currentSalary, expectedSalary, appliedPosition, nationality } = req.body;
    const resumeFilePath = req.file ? req.file.filename : null; 

    if (!name || !email || !jobTitle || !req.file) {
        if (req.file) fs.unlinkSync(req.file.path);
        return res.status(400).json({ message: "Required fields (Name, Email, Job Title) and Resume File must be provided." });
    }

    db.get("SELECT * FROM resumes WHERE email = ?", [email], (err, row) => {
        if (err) {
            console.error("❌ Duplicate Check DB Error:", err); 
            if (req.file) fs.unlinkSync(req.file.path);
            return res.status(500).json({ message: "Duplicate check failed" });
        }
        if (row) {
            if (req.file) fs.unlinkSync(req.file.path);
            return res.status(400).json({ message: "Duplicate resume with same email!" });
        }

        const sql = `INSERT INTO resumes (name, email, jobTitle, experience, skills, phone, currentSalary, expectedSalary, appliedPosition, nationality, resumeFilePath) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
        const values = [name, email, jobTitle, experience, skills, phone, currentSalary, expectedSalary, appliedPosition, nationality, resumeFilePath];

        db.run(sql, values, function (err) {
            if (err) {
                console.error("❌ Final Insert DB Error:", err);
                if (req.file) fs.unlinkSync(req.file.path);
                return res.status(500).json({ message: `Failed to save resume and file. Details: ${err.message}` }); 
            }
            res.status(200).json({ message: "Resume saved", id: this.lastID, resumeFilePath: resumeFilePath });
        });
    });
});

// GET: Search Resumes
app.get('/api/resumes/search', (req, res) => {
  if (!db) {
    return res.status(500).json({ message: "Database not initialized." });
  }

  const searchQuery = (req.query.q || '').trim();
  if (!searchQuery) {
    return res.status(200).json([]);
  }

  const lowerCaseQuery = `%${searchQuery.toLowerCase()}%`;

  const sql = `
    SELECT * FROM resumes 
    WHERE 
      LOWER(name) LIKE ?
      OR LOWER(jobTitle) LIKE ?
      OR LOWER(CAST(experience AS TEXT)) LIKE ?
      OR LOWER(appliedPosition) LIKE ?
      OR LOWER(skills) LIKE ?
  `;

  db.all(
    sql,
    [
      lowerCaseQuery,
      lowerCaseQuery,
      lowerCaseQuery,
      lowerCaseQuery,
      lowerCaseQuery
    ],
    (err, rows) => {
      if (err) {
        console.error("❌ Search DB Error:", err);
        return res.status(500).json({ message: "Failed to perform search." });
      }
      res.status(200).json(rows);
    }
  );
});

// PUT: Update Resume Metadata (Only text data)
app.put('/api/resumes/:id', (req, res) => {
    if (!db) return res.status(500).json({ message: "Database not initialized." });
    
    const { id } = req.params;
    const { name, email, jobTitle, experience, skills, phone, currentSalary, expectedSalary, appliedPosition, nationality } = req.body;

    const sql = `
        UPDATE resumes SET 
            name = ?, email = ?, jobTitle = ?, experience = ?, skills = ?, phone = ?, 
            currentSalary = ?, expectedSalary = ?, appliedPosition = ?, nationality = ?
        WHERE id = ?`;
    
    const values = [name, email, jobTitle, experience, skills, phone, currentSalary, expectedSalary, appliedPosition, nationality, id];

    db.run(sql, values, function (err) {
        if (err) {
            console.error("❌ Metadata Update DB Error:", err);
            return res.status(500).json({ message: "Failed to update resume metadata." });
        }
        // Respond with the updated ID, which is often expected by the client
        res.status(200).json({ message: "Resume metadata updated successfully.", id: id });
    });
});


// 🔄 PATCH: Update ONLY the resume file (Handles file replacement and cleanup)
app.patch('/api/resumes/file/:id', upload.single('resumeFile'), (req, res) => {
    if (!db) return res.status(500).json({ message: "Database not initialized." });
    
    const { id } = req.params;
    
    // 1. Check if Multer successfully processed the file
    if (!req.file) {
        return res.status(400).json({ message: "No new resume file provided or upload failed." });
    }
    
    const newFilePath = req.file.filename;

    // DEBUGGING: Log that the file was received
    console.log(`DEBUG: PATCH received new file: ${newFilePath}`);

    // 2. Retrieve the old file path from the database (for cleanup)
    db.get("SELECT resumeFilePath FROM resumes WHERE id = ?", [id], (err, row) => {
        if (err) {
            // Clean up the new file if DB lookup fails
            fs.unlink(req.file.path, () => console.error("Cleanup: Failed new file deletion.")); 
            return res.status(500).json({ message: "Failed to look up old file path." });
        }
        if (!row) {
            fs.unlink(req.file.path, () => console.error("Cleanup: Failed new file deletion.")); 
            return res.status(404).json({ message: "Resume ID not found." });
        }

        const oldFilePath = row.resumeFilePath;

        // 3. Update the database with the new file path
        db.run("UPDATE resumes SET resumeFilePath = ? WHERE id = ?", [newFilePath, id], function (err) {
            if (err) {
                // Clean up the new file if DB update fails
                fs.unlink(req.file.path, () => console.error("Cleanup: Failed new file deletion.")); 
                console.error("File path update error:", err);
                return res.status(500).json({ message: "Failed to update file path in DB." });
            }

            // 4. Delete the old file from the disk (if it existed)
            if (oldFilePath) {
                const fullOldFilePath = path.join(uploadDir, oldFilePath);
                fs.unlink(fullOldFilePath, (unlinkErr) => {
                    if (unlinkErr) {
                        console.error(`❌ WARNING: Failed to delete old file ${oldFilePath}:`, unlinkErr); 
                    } else {
                        console.log(`SUCCESS: Deleted old file: ${oldFilePath}`);
                    }
                });
            }

            // 5. Success response (Returns the new file path for frontend update)
            res.status(200).json({ 
                message: "Resume file updated successfully.", 
                resumeFilePath: newFilePath // CRITICAL: Sends the new filename back to Angular
            });
        });
    });
});


// DELETE: Delete Resume (Handles disk file cleanup and DB record deletion)
app.delete('/api/resumes/:id', (req, res) => {
    if (!db) return res.status(500).json({ message: "Database not initialized." });
    
    const { id } = req.params;

    // 1. Retrieve the file path before deleting the record
    db.get("SELECT resumeFilePath FROM resumes WHERE id = ?", [id], (err, row) => {
        
        const filePathToDelete = (row && row.resumeFilePath) ? row.resumeFilePath : null;

        // 2. Delete the DB record
        db.run("DELETE FROM resumes WHERE id = ?", [id], function (err) {
            if (err) {
                console.error("❌ Delete DB Error:", err);
                return res.status(500).json({ message: "Failed to delete resume record." });
            }

            // 3. Delete the physical file (if path was found)
            if (filePathToDelete) {
                const fullPath = path.join(uploadDir, filePathToDelete);
                fs.unlink(fullPath, (unlinkErr) => {
                    if (unlinkErr) {
                        console.error(`❌ WARNING: Failed to delete physical file ${filePathToDelete}:`, unlinkErr);
                    } else {
                        console.log(`SUCCESS: Deleted file: ${filePathToDelete}`);
                    }
                });
            }

            res.status(200).json({ message: "Resume deleted successfully." });
        });
    });
});


// GET: Download Resume File
app.get('/api/resumes/download/:filename', (req, res) => {
    const filename = req.params.filename;
    const filePath = path.join(uploadDir, filename);

    if (fs.existsSync(filePath)) {
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        res.sendFile(filePath);
    } else {
        console.error(`❌ Download failed: File not found at path: ${filePath}`);
        res.status(404).json({ message: "File not found on server." });
    }
});
// ----------------------------------------------------
//  🔼 IMPORT EXCEL AND INSERT INTO DATABASE
// ----------------------------------------------------
const excelUpload = multer({ dest: path.join(userDataPath, 'excel-temp') });
const xlsx = require('xlsx');

app.post('/api/resumes/upload-excel', excelUpload.single('excelFile'), (req, res) => {
    if (!req.file) {
        return res.status(400).json({ message: "No Excel file uploaded." });
    }

    try {
        const workbook = xlsx.readFile(req.file.path);
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        const rows = xlsx.utils.sheet_to_json(sheet);

        const insertSQL = `
            INSERT INTO resumes 
            (name, email, jobTitle, experience, skills, phone, currentSalary, expectedSalary, appliedPosition, nationality)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `;

        let insertedCount = 0;
        let skippedDuplicates = 0;

        rows.forEach((row) => {
            // Convert all keys to normalized form
            const normalized = {};
            Object.keys(row).forEach((k) => {
                normalized[normalizeKey(k)] = row[k];
            });

            // Extract using normalized keys
            const name = normalized['name'] || '';
            const email = normalized['email'] || '';
            const jobTitle = normalized['jobtitle'] || normalized['job'] || '';
            const experience = normalized['experience'] || normalized['exp'] || '';
            const skills = normalized['skills'] || '';
            const phone = normalized['phone'] || '';
            const currentSalary = normalized['currentsalary'] || '';
            const expectedSalary = normalized['expectedsalary'] || '';
            const appliedPosition = normalized['appliedposition'] || '';
            const nationality = normalized['nationality'] || '';

            db.run(
                insertSQL,
                [
                    name,
                    email,
                    jobTitle,
                    experience,
                    skills,
                    phone,
                    currentSalary,
                    expectedSalary,
                    appliedPosition,
                    nationality
                ],
                (err) => {
                    if (err) {
                        if (err.message.includes("SQLITE_CONSTRAINT")) {
                            skippedDuplicates++;
                        }
                    } else {
                        insertedCount++;
                    }
                }
            );
        });

        // Clean temp file
        fs.unlinkSync(req.file.path);

        setTimeout(() => {
            res.json({
                message: "Excel imported successfully",
                inserted: insertedCount,
                duplicatesSkipped: skippedDuplicates
            });
        }, 300);

    } catch (error) {
        console.error("Excel import error:", error);
        res.status(500).json({ message: "Failed to import Excel" });
    }
});

// ----------------------------------------------------
//  🔽 EXPORT ALL DATA AS EXCEL
// ----------------------------------------------------
app.get('/api/resumes/export-excel', (req, res) => {

    const sql = `
      SELECT
        name,
        email,
        jobTitle,
        experience,
        skills,
        phone,
        currentSalary,
        expectedSalary,
        appliedPosition,
        nationality,
        resumeFilePath
      FROM resumes
    `;

    db.all(sql, [], (err, rows) => {
        if (err) {
            console.error("Excel export DB error:", err);
            return res.status(500).json({ message: "Failed to export Excel" });
        }

        const ws = xlsx.utils.json_to_sheet(rows);
        const wb = xlsx.utils.book_new();
        xlsx.utils.book_append_sheet(wb, ws, "Resumes");

        const exportDir = path.join(userDataPath, "exports");
        if (!fs.existsSync(exportDir)) {
            fs.mkdirSync(exportDir, { recursive: true });
        }

        const filePath = path.join(exportDir, "resume_data.xlsx");
        xlsx.writeFile(wb, filePath);

        res.download(filePath);
    });
});

// ----------------------------------------------------
// 🔽 EXPORT FILTERED SEARCH RESULT AS EXCEL
// ----------------------------------------------------
app.post('/api/resumes/export-excel-filtered', (req, res) => {
    const search = req.body.search || "";
    const like = `%${search}%`;

    const sql = `
        SELECT *
        FROM resumes
        WHERE 
            name LIKE ?
            OR email LIKE ?
            OR jobTitle LIKE ?
            OR experience LIKE ?
            OR appliedPosition LIKE ?
            OR skills LIKE ?
            OR phone LIKE ?
            OR currentSalary LIKE ?
            OR expectedSalary LIKE ?
            OR nationality LIKE ?
    `;

    db.all(sql, [like, like, like, like, like, like, like, like, like, like], (err, rows) => {
        if (err) {
            console.error("Filtered Excel export error:", err);
            return res.status(500).json({ message: "Failed to export filtered Excel" });
        }

        const ws = xlsx.utils.json_to_sheet(rows);
        const wb = xlsx.utils.book_new();
        xlsx.utils.book_append_sheet(wb, ws, "Filtered");

        const fileName = `filtered_resume_${Date.now()}.xlsx`;

        const exportDir = path.join(userDataPath, "exports");
        if (!fs.existsSync(exportDir)) fs.mkdirSync(exportDir, { recursive: true });

        const filePath = path.join(exportDir, fileName);
        xlsx.writeFile(wb, filePath);

        res.download(filePath);
    });
});
startServer(dbPath);
module.exports = { startServer };