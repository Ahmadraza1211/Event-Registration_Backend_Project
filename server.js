const express = require('express');
const path = require('path');
const db = require('./database');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// 1. Routes for create event handler
app.post('/api/events', (req, res) => {
    try {
        const { name, total_seats, event_date } = req.body;

        // if any of data is Missing then send error message
        if (!name || !total_seats || !event_date) {
            return res.status(400).json({ error: "All fields (name, total_seats, event_date) are required." });
        }
        // convert it into Number
        const seats = parseInt(total_seats);
        // if seats are not number or less then 0 then send error message
        if (isNaN(seats) || seats <= 0) {
            return res.status(400).json({ error: "Total seats must be a number greater than 0." });
        }

        const chosenDate = new Date(event_date);
        const today = new Date(); // get today's date
        today.setHours(0, 0, 0, 0);
        // if chosen date is less then or equal to today's date then send error message
        if (chosenDate <= today) {
            return res.status(400).json({ error: "Event date must be in the future." });
        }

        const query = `INSERT INTO events (name, total_seats, available_seats, event_date) VALUES (?, ?, ?, ?)`;
                // In this environment, db.run(sql, [params], [callback]) executes a query 
        db.run(query, [name.trim(), seats, seats, event_date], function (err) {
            if (err) {
                if (err.message.includes('UNIQUE constraint failed')) {
                    return res.status(400).json({ error: "Event name must be unique." });
                }
                return res.status(500).json({ error: "Database error: " + err.message });
            }
            res.status(201).json({ id: this.lastID, message: "Event created successfully!" });
        });
    } catch (error) {
        res.status(500).json({ error: "Server Error: " + error.message });
    }
});

// 2. VIEW EVENTS (with Filter and Sorting)
app.get('/api/events', (req, res) => {
    try {
        const todayStr = new Date().toISOString().split('T')[0];

        // Always filtering upcoming only and sorting by date as per requirement
        const query = `
            SELECT id, name, total_seats, available_seats, (total_seats - available_seats) AS total_registrations, event_date 
            FROM events 
            WHERE event_date >= ? 
            ORDER BY event_date ASC
        `;

        db.all(query, [todayStr], (err, rows) => {
            if (err) return res.status(500).json({ error: err.message });
            res.json(rows);
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// 3. REGISTER USER FOR EVENT (Handles Race Conditions Safely via Transaction Locks)
app.post('/api/register', (req, res) => {
    const { user_name, event_id } = req.body;

    if (!user_name || !event_id) {
        return res.status(400).json({ error: "User name and Event ID are required." });
    }

    // Begin IMMEDIATE transaction to lock database state from race conditions
    db.serialize(() => {
        db.run("BEGIN IMMEDIATE TRANSACTION");

        // Check A: Check seat availability and if event exists
        db.get("SELECT id, available_seats FROM events WHERE id = ?", [event_id], (err, event) => {
            if (err || !event) {
                db.run("ROLLBACK");
                return res.status(404).json({ error: "Event not found." });
            }

            if (event.available_seats <= 0) {
                db.run("ROLLBACK");
                return res.status(400).json({ error: "Cannot register. Event is full!" });
            }

            // check B: Check for duplicate registration
            db.get("SELECT id FROM registrations WHERE event_id = ? AND user_name = ? AND status = 'ACTIVE'",
                [event_id, user_name.trim()], (err, duplicate) => {
                    if (duplicate) {
                        db.run("ROLLBACK");
                        return res.status(400).json({ error: "Same user cannot register twice for the same event." });
                    }

                    // check C: Complete registration & decrement seat count
                    db.run("INSERT INTO registrations (event_id, user_name) VALUES (?, ?)", [event_id, user_name.trim()], function (err) {
                        if (err) {
                            db.run("ROLLBACK");
                            return res.status(500).json({ error: "Registration failed." });
                        }

                        db.run("UPDATE events SET available_seats = available_seats - 1 WHERE id = ?", [event_id], (err) => {
                            if (err) {
                                db.run("ROLLBACK");
                                return res.status(500).json({ error: "Failed to update seat capacity." });
                            }

                            db.run("COMMIT");
                            return res.status(201).json({ message: "Registration successful!" });
                        });
                    });
                });
        });
    });
});

// 4. CANCEL REGISTRATION
app.post('/api/cancel', (req, res) => {
    const { user_name, event_id } = req.body;

    if (!user_name || !event_id) {
        return res.status(400).json({ error: "User name and Event ID are required." });
    }

    db.serialize(() => {
        db.run("BEGIN IMMEDIATE TRANSACTION");

        // Verify if active registration exists
        db.get("SELECT id FROM registrations WHERE event_id = ? AND user_name = ? AND status = 'ACTIVE'",
            [event_id, user_name.trim()], (err, reg) => {
                if (err || !reg) {
                    db.run("ROLLBACK");
                    return res.status(404).json({ error: "Active registration matching those credentials not found." });
                }

                // Update registration status to CANCELLED
                db.run("UPDATE registrations SET status = 'CANCELLED' WHERE id = ?", [reg.id], (err) => {
                    if (err) {
                        db.run("ROLLBACK");
                        return res.status(500).json({ error: "Cancellation update failed." });
                    }

                    // Restore seat back to event capacity
                    db.run("UPDATE events SET available_seats = available_seats + 1 WHERE id = ?", [event_id], (err) => {
                        if (err) {
                            db.run("ROLLBACK");
                            return res.status(500).json({ error: "Failed to restore seat capacity." });
                        }

                        db.run("COMMIT");
                        return res.status(200).json({ message: "Registration successfully cancelled." });
                    });
                });
            });
    });
});

// 5. VIEW REGISTRATIONS FOR EVENT
app.get('/api/events/:id/registrations', (req, res) => {
    const eventId = req.params.id;
    const query = `
        SELECT user_name, registration_time 
        FROM registrations 
        WHERE event_id = ? AND status = 'ACTIVE'
        ORDER BY registration_time DESC
    `;
    db.all(query, [eventId], (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        
        // Ensure timestamp is properly formatted for correct timezone parsing in frontend
        const formattedRows = rows.map(r => {
            let t = r.registration_time;
            if (!t.includes('Z') && !t.includes('T')) {
                t = t.replace(' ', 'T') + 'Z';
            }
            return { ...r, registration_time: t };
        });
        
        res.json(formattedRows);
    });
});

const PORT = 3000;
app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));