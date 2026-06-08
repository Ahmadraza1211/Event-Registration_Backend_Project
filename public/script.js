
        const alertBox = document.getElementById('alertBox');
        const modal = document.getElementById('registrationsModal');



        function closeModal(event) {
            if (event && event.target !== modal && !event.target.classList.contains('close-btn')) return;
            modal.classList.remove('active');
        }

        function showAlert(msg, isError = false) {
            alertBox.className = `alert ${isError ? 'alert-error' : 'alert-success'}`;
            alertBox.innerText = msg;
            alertBox.style.display = 'block';
            setTimeout(() => { alertBox.style.display = 'none'; }, 5000);
        }



        async function viewRegistrations(eventId, eventName) {
            document.getElementById('modalEventName').innerText = `${eventName} - Registrations`;
            const listContainer = document.getElementById('registrationsList');
            listContainer.innerHTML = '<div class="empty-state">Loading registrations...</div>';
            
            modal.classList.add('active');

            try {
                const res = await fetch(`/api/events/${eventId}/registrations`);
                const data = await res.json();
                
                if (data.length === 0) {
                    listContainer.innerHTML = '<div class="empty-state">No one has registered for this event yet.</div>';
                    return;
                }

                listContainer.innerHTML = data.map(reg => {
                    const initials = reg.user_name.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase();
                    const date = new Date(reg.registration_time).toLocaleString();
                    return `
                        <div class="registration-item">
                            <div class="reg-user">
                                <div class="user-avatar">${initials}</div>
                                ${reg.user_name}
                            </div>
                            <div class="reg-time">${date}</div>
                        </div>
                    `;
                }).join('');
            } catch (err) {
                listContainer.innerHTML = '<div class="empty-state" style="color: var(--danger)">Failed to load registrations.</div>';
            }
        }



        // Fetch and display active events      -------->
        async function fetchEvents() {
            try {
                const res = await fetch('/api/events');
                const data = await res.json();
                const container = document.getElementById('eventsContainer');
                
                if (data.length === 0) {
                    container.innerHTML = '<div class="empty-state">No upcoming events found.</div>';
                    return;
                }

                container.innerHTML = data.map(evt => `
                    <div class="event-card" onclick="viewRegistrations(${evt.id}, '${evt.name.replace(/'/g, "\\'")}')" title="Click to view registrations">
                        <div class="event-info">
                            <h3>${evt.name} <span style="color:var(--text-muted); font-size:1rem; font-weight:normal;">#${evt.id}</span></h3>
                            <div class="event-details">
                                <span>📅 ${new Date(evt.event_date).toLocaleDateString(undefined, { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' })}</span>
                                <span>👥 ${evt.total_registrations} Registered</span>
                            </div>
                        </div>
                        <div style="text-align: right;">
                            <span class="badge ${evt.available_seats > 0 ? 'badge-success' : 'badge-danger'}">
                                ${evt.available_seats} / ${evt.total_seats} Seats left
                            </span>
                        </div>
                    </div>
                `).join('');
            } catch (err) {
                showAlert('Error connecting to backend servers', true);
            }
        }

        //       <-----  Event Creation Form    -------->
        document.getElementById('createEventForm').addEventListener('submit', async (e) => {
            e.preventDefault();
            const body = {
                name: document.getElementById('evtName').value,
                total_seats: document.getElementById('evtSeats').value,
                event_date: document.getElementById('evtDate').value
            };

            const res = await fetch('/api/events', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body)
            });
            const data = await res.json();

            if (res.ok) {
                showAlert(data.message);
                document.getElementById('createEventForm').reset();
                fetchEvents();
            } else {
                showAlert(data.error, true);
            }
        });

        // handle registration and cancellation Actions      -------->
        async function submitRegistration(action) {
            const url = action === 'register' ? '/api/register' : '/api/cancel';
            const body = {
                event_id: document.getElementById('regEventId').value,
                user_name: document.getElementById('regUserName').value
            };

            if(!body.event_id || !body.user_name) {
                showAlert("Please enter both Event ID and User Name.", true);
                return;
            }

            const res = await fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body)
            });
            const data = await res.json();

            if (res.ok) {
                showAlert(data.message);
                document.getElementById('registerForm').reset();
                fetchEvents();
            } else {
                showAlert(data.error, true);
            }
        }

        // Initial Load
        fetchEvents();
 