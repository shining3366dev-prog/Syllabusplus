let allSubjects = [];
function getLangFromURL() {
    const params = new URLSearchParams(window.location.search);
    return params.get('lang') || 'en';
}
// 1. Load Data
function loadSubjects() {
    // Content backend resolved from core/config.js (no hard-coded paths).
    const WIDGETS_URL = NONAME.dataUrl('course-card-widgets.csv', true);
    const IMAGES_BASE_URL = NONAME.dataUrl('images/') ;

    console.log("Fetching URL:", WIDGETS_URL);

    fetch(WIDGETS_URL)
        .then(res => {
            if (!res.ok) throw new Error(`Database connection failed: ${res.status}`);
            return res.text();
        })
        .then(csvText => {
            if (csvText.trim().startsWith("<!DOCTYPE")) {
                throw new Error("Invalid CSV: GitHub returned an HTML error page.");
            }

            const rows = csvText.split('\n').slice(1);
            
            allSubjects = rows.map(row => {
                if (!row || row.trim() === '') return null;
                const cols = row.split(';');
                if (cols.length < 3) return null;

                // --- IMAGE LOGIC RESTORED ---
                let imageName = cols[4]?.trim();
                let finalImageUrl = '';

                // If CSV has a filename (e.g. "math.jpg"), combine it with base URL
                if (imageName && imageName.length > 0) {
                    if (imageName.startsWith('http')) {
                        finalImageUrl = imageName;            // already a full link
                    } else if (imageName.includes('/')) {
                        finalImageUrl = NONAME.dataUrl(imageName); // path relative to the DB root (e.g. "claude generated images/english.svg")
                    } else {
                        finalImageUrl = IMAGES_BASE_URL + imageName; // bare filename → images/
                    }
                }
                // -----------------------------

                return {
                    title: cols[0]?.trim(),
                    desc: cols[1]?.trim(),
                    isAvailable: cols[2]?.trim().toUpperCase() === 'TRUE',
                    bgColor: cols[3]?.trim(),
                    image: finalImageUrl, // Use the constructed URL
                    years: cols[5] ? cols[5].replace(/[\r\n]/g, "").trim().split(',').map(y => y.trim()).filter(y => y) : [],
                    group: (cols[6] || '').trim(),
                    levelList: (cols[7] || '').trim(),
                    activeLevel: (cols[8] || '').trim()
                };
            }).filter(item => item !== null);

            allSubjects = mergeGroups(allSubjects);

            // Recover saved year from Sidebar selection
            let savedYear = localStorage.getItem('selectedYear');
            if (!savedYear || savedYear === "null") savedYear = "ALL";
            
            updateActiveButton(savedYear);
            renderGrid(savedYear);
        })
        .catch(err => {
            console.error("Critical Error:", err);
            const grid = document.getElementById('subject-grid');
            if (grid) grid.innerHTML = `<p style="color:red; text-align:center;">Error loading data. Check console.</p>`;
        });
}

// Merge rows that share a Group column (e.g. Languages, Maths, Luxembourgish)
// into a single card with one button per member — L1/L2/L3, 4/6 periods, etc.
function mergeGroups(rows) {
    const groups = {};
    const singles = [];
    rows.forEach(r => {
        if (r.group) {
            if (!groups[r.group]) groups[r.group] = [];
            groups[r.group].push(r);
        } else {
            singles.push(r);
        }
    });
    Object.keys(groups).forEach(g => {
        const members = groups[g];
        const years = [];
        members.forEach(m => m.years.forEach(y => { if (y && !years.includes(y)) years.push(y); }));
        singles.push({
            title: g,
            desc: members.map(m => m.title).join(' · '),
            isAvailable: members.some(m => m.isAvailable),
            bgColor: members[0].bgColor,
            image: members[0].image,
            years,
            group: g,
            buttons: members.map(m => ({
                label: m.title,
                labelKey: `subject_${m.title.toLowerCase().replace(/\s+/g, '_')}`,
                subject: m.title,
                isAvailable: m.isAvailable,
                years: m.years
            }))
        });
    });
    return singles;
}

// Fetch an .svg thumbnail and inline it into the card banner, so it renders
// crisply at any size and its <text> can use the page's loaded fonts (Fraunces).
// Any failure leaves the solid hue placeholder in place — no broken-image icon.
function injectThumbnail(el, url) {
    if (!el || !url) return;
    fetch(url)
        .then(res => res.ok ? res.text() : Promise.reject(res.status))
        .then(txt => {
            if (txt.indexOf('<svg') === -1) return; // 404/HTML, not an SVG
            el.innerHTML = txt;
        })
        .catch(() => { /* keep the background-color fallback */ });
}

// 1. Unified Filter Function
window.filterYear = function(year) {
    // Save selection
    localStorage.setItem('selectedYear', year);
    
    // Update UI (Sync both Dropdown and Buttons)
    updateActiveButton(year);
    
    // Render
    renderGrid(year);
}

// 2. Sync Helper (Updates both Inputs)
function updateActiveButton(year) {
    // A. Update Buttons (Desktop)
    const buttons = document.querySelectorAll('.year-btn');
    buttons.forEach(btn => {
        if(btn.innerText.includes(year) || (year === 'ALL' && btn.innerText.includes('All'))) {
            btn.classList.add('active');
        } else {
            btn.classList.remove('active');
        }
    });

    // B. Update Dropdown (Mobile)
    const dropdown = document.getElementById('mobile-year-select');
    if (dropdown) {
        dropdown.value = year;
    }
}

// 3. Render Grid with GUARANTEED Sorting
function renderGrid(selectedYear) {
    const grid = document.getElementById('subject-grid');
    if (!grid) return;
    
    grid.innerHTML = '';

    // STEP 1: Filter by year
    const filteredSubjects = allSubjects.filter(sub => {
        if (selectedYear === "ALL") return true;
        // Trim allows "S1 " to match "S1"
        return sub.years.some(y => y.trim() === selectedYear);
    });

    // STEP 2: FORCE SORT - Available courses ALWAYS come first
    filteredSubjects.sort((a, b) => {
        // Convert boolean to number: true = 0, false = 1
        // This ensures available (true/0) comes before unavailable (false/1)
        const aValue = a.isAvailable ? 0 : 1;
        const bValue = b.isAvailable ? 0 : 1;
        return aValue - bValue;
    });

    console.log('Sorted subjects:', filteredSubjects.map(s => ({title: s.title, available: s.isAvailable})));

    if (filteredSubjects.length === 0) {
        grid.innerHTML = '<p style="grid-column:1/-1; text-align:center; color:#888;">No subjects found for this year.</p>';
        return;
    }

    // STEP 3: Render cards
    filteredSubjects.forEach(subject => {
        const lang = getLangFromURL();
        
        // Translate subject title
        const subjectKey = `subject_${subject.title.toLowerCase().replace(/\s+/g, '_')}`;
        const translatedTitle = window.I18N_DATA?.[subjectKey]?.[lang] || subject.title;
        
        // Translate button text
        const buttonText = subject.isAvailable 
            ? (window.I18N_DATA?.['view_files']?.[lang] || 'View Files')
            : (window.I18N_DATA?.['coming_soon']?.[lang] || 'Coming Soon');
        
        let linkHTML;
        if (subject.group && subject.buttons) {
            const btns = subject.buttons.map(b => {
                const bLabel = subject.group === 'Maths'
                    ? b.label.replace(/\s*Maths$/, '')
                    : subject.group === 'Luxembourgish'
                        ? b.label.replace(/\s*Luxembourgish$/, '')
                        : (window.I18N_DATA?.[b.labelKey]?.[lang] || b.label);
                const enabled = b.isAvailable &&
                    (selectedYear === 'ALL' || b.years.some(y => y === selectedYear));
                const url = NONAME.url('files', { subject: b.subject, lang });
                return enabled
                    ? `<button onclick="window.location.href='${url}'">${bLabel}</button>`
                    : `<button disabled>${bLabel}</button>`;
            }).join('');
            linkHTML = `<div class="card-btns">${btns}</div>`;
        } else if (subject.levelList) {
            const active = subject.activeLevel.split(',').map(s => s.trim()).filter(Boolean);
            const url = NONAME.url('files', { subject: subject.title, lang });
            const btns = subject.levelList.split(',').map(lv => {
                const level = lv.trim();
                const enabled = subject.isAvailable && active.includes(level) &&
                    (selectedYear === 'ALL' || subject.years.some(y => y === selectedYear));
                return enabled
                    ? `<button onclick="window.location.href='${url}'">${level}</button>`
                    : `<button disabled>${level}</button>`;
            }).join('');
            linkHTML = `<div class="card-btns">${btns}</div>`;
        } else {
            const filesUrl = NONAME.url('files', { subject: subject.title, lang: lang });
            linkHTML = subject.isAvailable
                ? `<button onclick="window.location.href='${filesUrl}'">${buttonText}</button>`
                : `<button disabled>${buttonText}</button>`;
        }
            
        let yearBadgeHTML = '';
        if (subject.years && subject.years.length > 0) {
            yearBadgeHTML = `<p style="color:#27ae60; font-weight:700; font-size:0.8rem; margin-bottom:5px;">🎓 ${subject.years.join(', ')}</p>`;
        }

        // Background: inline SVG thumbnail, raster image, or solid colour.
        const isSvg = subject.image && /\.svg(?:[?#]|$)/i.test(subject.image);
        let backgroundStyle;
        if (isSvg) {
            // Show the subject hue instantly; the real SVG is injected after mount.
            backgroundStyle = `background-color: ${subject.bgColor || 'var(--paper-2)'};`;
        } else if (subject.image) {
            backgroundStyle = `background-image: url('${subject.image}');`;
        } else {
            backgroundStyle = `background-color: ${subject.bgColor || '#3498db'};`;
        }

        const card = document.createElement('div');
        card.className = `course-card ${subject.isAvailable ? '' : 'disabled'}`;
        card.innerHTML = `
            <div class="card-image" style="${backgroundStyle}"></div>
            <div class="card-text">
                <h3>${translatedTitle}</h3>
                <p>${subject.desc || ''}</p>
                ${yearBadgeHTML}
                ${linkHTML}
            </div>
        `;
        grid.appendChild(card);

        if (isSvg) injectThumbnail(card.querySelector('.card-image'), subject.image);
    });
}

document.addEventListener('DOMContentLoaded', loadSubjects);
