/**
 * SYLLABUS+ FILE EXPLORER ENGINE
 * Fixed: Year switching scrolls to top, clears file URL param, handles empty file lists, added image support
 */

// --- CONFIGURATION ---
function getUIString(key, lang) {
    return window.I18N_DATA?.[key]?.[lang]
        || window.I18N_DATA?.[key]?.en
        || UI_FALLBACK_EN[key]
        || key;
}

// English defaults so quiz/explorer buttons never render raw keys like "ui_skip",
// even before the translations CSV has loaded (or if it fails to fetch).
const UI_FALLBACK_EN = {
    ui_start_quiz: 'Start Quiz',
    ui_skip: 'Skip Question',
    ui_next: 'Next Question',
    ui_results: 'See Results',
    ui_back: 'Back to List',
    ui_prev_nav: 'Previous',
    ui_next_nav: 'Next',
    ui_question: 'Question',
    ui_questions: 'Questions',
    ui_quiz_title: 'Knowledge Check',
    ui_example: 'Example',
    ui_source: 'Source',
    ui_translation: 'In plain English',
    ui_vocabulary: 'Vocabulary',
    ui_try_again: 'Try Again',
    ui_keep_practicing: 'Keep practicing!',
    ui_good_job: 'Good job!',
    ui_outstanding: 'Outstanding!',
    ui_you_got: 'You got',
    ui_out_of: 'out of',
    ui_correct: 'correct'
};

// Content backend resolved from core/config.js (falls back if core is absent).
const BASE_URL = (window.NONAME && window.NONAME.config && window.NONAME.config.databaseUrl)
    || window.BASE_URL
    || '../Syllabusplus-Database';

window.BASE_URL = BASE_URL;
window.quizzes = window.quizzes || {};

// Detect if mobile
function isMobile() {
    return window.innerWidth <= 768;
}

// --- SOUND EFFECTS ---
const QUIZ_SOUNDS = {
    correct: "https://www.myinstants.com/media/sounds/correct.mp3",  
    wrong: "https://www.myinstants.com/media/sounds/wrong-answer-sound-effect.mp3", 
    win: "https://www.myinstants.com/media/sounds/tadaaa.mp3",          
    lose: "https://www.myinstants.com/media/sounds/sound-fail-fallo.mp3"         
};

// --- HELPER FUNCTIONS ---
function getLangFromURL() {
    const params = new URLSearchParams(window.location.search);
    return params.get('lang') || 'en';
}

function getSubjectFromURL() {
    return new URLSearchParams(window.location.search).get('subject');
}

// --- READER MODE (Read branch) ---
// reader.html sets window.READER_CONFIG = { dataDir, route, backRoute } BEFORE this
// script loads, pointing the same article engine at book-chapters/ and the reader
// route instead of articles_data/ + files.html. Absent config = classic behaviour.
function readerCfg() {
    return window.READER_CONFIG || null;
}
function articleDataDir() {
    const rc = readerCfg();
    return (rc && rc.dataDir) || 'articles_data';
}

function getFileFromURL() {
    return new URLSearchParams(window.location.search).get('file');
}

function playSound(type) {
    try {
        const audio = new Audio(QUIZ_SOUNDS[type]);
        audio.volume = 0.5; 
        audio.play().catch(e => console.log("Audio autoplay blocked:", e));
    } catch (e) { 
        console.warn("Sound error:", e); 
    }
}

function translateSubjectTitle(subjectName) {
    const lang = getLangFromURL();
    const subjectKey = `subject_${subjectName.toLowerCase().replace(/\s+/g, '_')}`;
    return window.I18N_DATA?.[subjectKey]?.[lang] || subjectName;
}

// --- LANGUAGE UPDATE FUNCTION ---
window.updateArticleLanguage = async function(fileLink, langCode) {
    const container = document.getElementById('article-viewer');
    if (!container) return;
    
    const scrollPos = container.scrollTop;
    
    try {
        const res = await fetch(`${BASE_URL}/${articleDataDir()}/${fileLink}?t=${Date.now()}`);
        if (!res.ok) {
            console.error("Failed to fetch article:", res.status);
            return;
        }
        const data = await res.json();
        
        // 1. Update Title
        const titleElement = container.querySelector('.wiki-header h1');
        if (titleElement) {
            const displayTitle = data[`title_${langCode}`] || data.title;
            titleElement.innerHTML = parseInlineMath(displayTitle);
        }
        
        // 2. Update ALL sections
        const sections = container.querySelectorAll('.wiki-section');
        data.sections.forEach((sectionData, index) => {
            if (!sections[index]) return;
            
            const section = sections[index];
            const getField = (base) => sectionData[`${base}_${langCode}`] || sectionData[base] || '';
            
            const heading = section.querySelector('h2');
            const headingText = getField('heading');
            if (heading && headingText) {
                heading.textContent = headingText;
            }

            // Update Image Language if applicable
            const imgElement = section.querySelector('.wiki-article-img');
            const imageStr = getField('image');
            if (imgElement && imageStr) {
                imgElement.src = imageStr.startsWith('http') ? imageStr : `${BASE_URL}/articles_data/${imageStr}`;
            }

            // Re-localize an inline diagram's labels (no re-fetch needed)
            const diagramEl = section.querySelector('.wiki-diagram');
            if (diagramEl && sectionData.labels) {
                diagramEl.querySelectorAll('[data-label]').forEach(t => {
                    const set = sectionData.labels[t.getAttribute('data-label')];
                    if (set) t.textContent = set[langCode] || set.en || t.textContent;
                });
            }
            
            switch(sectionData.type) {
                case 'intro':
                case 'text':
                    const paragraph = section.querySelector('p');
                    const textContent = getField('content');
                    if (paragraph && textContent) {
                        paragraph.innerHTML = parseInlineMath(getField('content'));
                    }
                    break;
                    
                case 'formula':
                    const formulaP = section.querySelector('p');
                    const formulaContent = getField('content');
                    if (formulaP && formulaContent) {
                        formulaP.innerHTML = parseInlineMath(formulaContent);
                    }
                    break;
                    
                case 'example':
                    const exampleBox = section.querySelector('.example-box');
                    const exampleContent = getField('content');
                    if (exampleBox && exampleContent) {
                        exampleBox.innerHTML = `<strong>${getUIString('ui_example', langCode)}:</strong> ${parseInlineMath(exampleContent)}`;
                    }
                    break;

                case 'quote': {
                    const quoteBlock = section.querySelector('.quote-block');
                    if (quoteBlock) {
                        const cite = getField('cite');
                        quoteBlock.innerHTML = parseInlineMath(getField('content')) + (cite ? `<cite>${cite}</cite>` : '');
                    }
                    break;
                }

                case 'translation': {
                    const transBlock = section.querySelector('.translation-block');
                    if (transBlock) {
                        transBlock.innerHTML = `<span class="block-tag">${getUIString('ui_translation', langCode)}</span><p>${parseInlineMath(getField('content'))}</p>`;
                    }
                    break;
                }

                case 'vocabulary': {
                    const vocabBlock = section.querySelector('.vocab-block');
                    if (vocabBlock) {
                        vocabBlock.innerHTML = `<span class="block-tag">${getUIString('ui_vocabulary', langCode)}</span>${vocabHTML(sectionData, langCode)}`;
                    }
                    break;
                }
                    
                case 'scratch':
                    const scratchTitle = section.querySelector('.scratch-sidebar h3');
                    const scratchDesc = section.querySelector('.scratch-description');
                    
                    const titleText = getField('widgetTitle') || getField('title') || "Interactive Demo";
                    if (scratchTitle) {
                        scratchTitle.textContent = titleText;
                    }
                    if (scratchDesc) {
                        const descText = getField('description');
                        scratchDesc.innerHTML = descText ? parseInlineMath(descText) : "Click the Green Flag to start.";
                    }
                    break;
                    
                case 'simulation': {
                    const simId = `sim-${index}`;
                    const el = section.querySelector('.sim-container');
                    const simTitle = getField('title');
                    const simDesc = getField('description');
                    if (el) {
                        const t = el.querySelector('.sim-title');
                        const d = el.querySelector('.sim-desc');
                        if (t) t.textContent = simTitle;
                        if (d) d.textContent = simDesc || '';
                    }
                    if (window.sims && window.sims[simId]) {
                        window.stopSimulation(simId);
                        window.bootSimulation(simId, sectionData, langCode);
                    }
                    break;
                }

                case 'quiz':
                    const quizId = `quiz-sec-${index}`;
                    if (window.quizzes && window.quizzes[quizId]) {
                        window.quizzes[quizId].questions = sectionData.questions.map(q => ({
                            question: q[`question_${langCode}`] || q.question,
                            options: q[`options_${langCode}`] || q.options,
                            correct: q.correct,
                            mode: q.mode,
                            answer: q.answer,
                            pairs: q.pairs,
                            blanks: q.blanks
                        }));
                        window.quizzes[quizId].title = getField('title') || getUIString('ui_quiz_title', langCode);
                        window.quizzes[quizId].description = getField('description');
                        
                        if (window.renderQuizQuestion) {
                            window.renderQuizQuestion(quizId);
                        }
                    }
                    break;
            }
        });
        
        // 3. Update Navigation Buttons
        const navButtons = container.querySelectorAll('.nav-btn .nav-info span:first-child');
        navButtons.forEach(label => {
            const text = label.textContent.trim().toLowerCase();
            if (text.includes('previous') || text.includes('précédent') || text.includes('zurück')) {
                label.textContent = getUIString('ui_prev_nav', langCode);
            } else if (text.includes('next') || text.includes('suivant') || text.includes('weiter')) {
                label.textContent = getUIString('ui_next_nav', langCode);
            } else if (text.includes('back') || text.includes('retour')) {
                label.textContent = getUIString('ui_back', langCode);
            }
        });
        
        container.setAttribute('data-current-lang', langCode);
        
        requestAnimationFrame(() => {
            container.scrollTop = scrollPos;
        });
        
    } catch (err) {
        console.error("Language update error:", err);
    }
};

// --- MAIN LOAD FUNCTION ---
async function loadFiles(isSilent = false) {
    const currentSubject = getSubjectFromURL();
    const currentLang = getLangFromURL();
    const fileToAutoLoad = getFileFromURL(); 
    
    const titleElement = document.getElementById('subject-title');
    const treeContainer = document.getElementById('file-tree');
    
    if (!currentSubject) {
        if (titleElement) titleElement.innerText = "Select a Subject";
        return;
    }
    
    if (titleElement) titleElement.innerText = currentSubject;

    const availableYears = await setupYearDropdown(currentSubject);

    let savedYear = localStorage.getItem('selectedYear') || "ALL";
    const dropdown = document.getElementById('file-year-select');

    if (availableYears.length > 0 && !availableYears.includes(savedYear) && savedYear !== "ALL") {
        savedYear = availableYears.length > 1 ? "ALL" : availableYears[0];
        localStorage.setItem('selectedYear', savedYear);
    }
    if (dropdown) {
        dropdown.value = savedYear;
        // Prevent auto-scroll when dropdown value is set programmatically
        dropdown.blur();
    }

    if (!isSilent && treeContainer) {
        treeContainer.innerHTML = '<p style="padding:20px; opacity:0.5;">Loading...</p>';
        
        // Show empty state while loading (only on desktop or if no file param)
        const emptyState = document.getElementById('empty-state');
        if (emptyState && !fileToAutoLoad && !isMobile()) {
            emptyState.style.display = 'flex';
        }
    }

    const FILES_URL = `${BASE_URL}/subject-files.csv?t=${Date.now()}`;
    
    try {
        // 1. FETCH DATA
        const res = await fetch(FILES_URL);
        const csvText = await res.text();
        const rows = csvText.split('\n').slice(1);
        
        let totalFiles = 0;
        const fileStructure = {};
        window.currentFilesList = []; 

        const filesToFetch = [];

        rows.forEach(row => {
            if (!row.trim()) return;
            const [subj, year, path, link] = row.split(';').map(c => c?.trim());

            if (subj && subj.toLowerCase() === currentSubject.toLowerCase()) {
                if (savedYear !== "ALL" && year && year !== savedYear) return;

                totalFiles++;
                const folders = path ? path.split(/[/\\]/).filter(f => f.trim()) : []; 
                // In "All Years" mode, group the tree by year first so users can
                // toggle each year open/closed; a specific year needs no prefix.
                const groupedFolders = (savedYear === "ALL" && year) ? [year, ...folders] : folders;
                filesToFetch.push({ folders: groupedFolders, link });
            }
        });

        // 2. FETCH TITLES
        const titlePromises = filesToFetch.map(async (file) => {
            if (!file.link.endsWith('.json')) {
                return { ...file, title: file.link };
            }
            try {
            const jsonRes = await fetch(`${BASE_URL}/articles_data/${file.link}?t=${Date.now()}`);
                if (!jsonRes.ok) throw new Error();
                const jsonData = await jsonRes.json();
                const title = jsonData[`title_${currentLang}`] || jsonData.title || file.link;
                return { ...file, title };
            } catch (err) {
                return { ...file, title: file.link.replace('.json', '') };
            }
        });

        const filesWithTitles = await Promise.all(titlePromises);

        // 3. BUILD TREE DATA
        filesWithTitles.forEach(file => {
            let current = fileStructure;
            file.folders.forEach(folder => {
                const folderKey = `folder_${folder.toLowerCase().replace(/\s+/g, '_')}`;
                const translatedFolder = window.I18N_DATA?.[folderKey]?.[currentLang] || folder;
                
                if (!current[translatedFolder]) current[translatedFolder] = {};
                current = current[translatedFolder];
            });
            
            if (!current['__FILES__']) current['__FILES__'] = [];
            
            const fileObj = { name: file.title, link: file.link };
            current['__FILES__'].push(fileObj);
            window.currentFilesList.push(fileObj);
        });

        // 4. RENDER TREE TO DOM
        if (totalFiles === 0) {
            treeContainer.innerHTML = `<p style="padding:20px; font-style:italic; color:#666;">No content found.</p>`;
        } else {
            treeContainer.innerHTML = renderTree(fileStructure);
        }

        if (titleElement) {
            titleElement.innerText = translateSubjectTitle(currentSubject);
        }

        // 5. AUTO-SELECT FILE - DISABLED ON MOBILE
        if (!isSilent && !isMobile() && window.currentFilesList.length > 0) {
            requestAnimationFrame(() => {
                setTimeout(() => {
                    let targetFile = null;
                    
                    if (fileToAutoLoad) {
                        const decoded = decodeURIComponent(fileToAutoLoad);
                        
                        targetFile = window.currentFilesList.find(f => 
                            f.link === decoded ||
                            f.link.endsWith(decoded) ||
                            f.link.includes(decoded) ||
                            f.name === decoded ||
                            f.name.includes(decoded)
                        );
                    }
                    
                    if (!targetFile && window.currentFilesList.length > 0) {
                        targetFile = window.currentFilesList[0];
                    }
                    
                    if (targetFile) {
                        const treeItem = document.querySelector(`.file-item[data-link="${targetFile.link}"]`);
                        if (treeItem) {
                            let parent = treeItem.parentElement;
                            while (parent && parent !== treeContainer) {
                                if (parent.tagName === 'DETAILS') {
                                    parent.open = true;
                                }
                                parent = parent.parentElement;
                            }
                            
                            treeItem.scrollIntoView({ behavior: 'smooth', block: 'center' });
                        }
                        previewFile(targetFile.link, treeItem);
                    }
                }, 400);
            });
        } 
        else if (!isSilent && !isMobile() && window.currentFilesList.length === 0) {
            const emptyState = document.getElementById('empty-state');
            if (emptyState) {
                emptyState.style.display = 'flex';
            }
            
            const pdfViewer = document.getElementById('pdf-viewer');
            const articleViewer = document.getElementById('article-viewer');
            if (pdfViewer) pdfViewer.classList.add('hidden');
            if (articleViewer) articleViewer.classList.add('hidden');
        }
        else if (!isSilent && isMobile()) {
            const emptyState = document.getElementById('empty-state');
            if (emptyState) emptyState.style.display = 'none';
            
            if (fileToAutoLoad && window.currentFilesList.length > 0) {
                requestAnimationFrame(() => {
                    setTimeout(() => {
                        const decoded = decodeURIComponent(fileToAutoLoad);
                        const targetFile = window.currentFilesList.find(f => 
                            f.link === decoded || f.link.endsWith(decoded) || f.link.includes(decoded)
                        );
                        if (targetFile) {
                            const treeItem = document.querySelector(`.file-item[data-link="${targetFile.link}"]`);
                            previewFile(targetFile.link, treeItem);
                        }
                    }, 400);
                });
            }
        }
        else if (isSilent) {
            const activeLink = document.getElementById('article-viewer')?.getAttribute('data-current-file');
            if (activeLink) {
                setTimeout(() => {
                    const activeItem = document.querySelector(`.file-item[data-link="${activeLink}"]`);
                    if (activeItem) activeItem.classList.add('active');
                }, 50);
            }
        }

    } catch (err) {
        console.error('File Load Error:', err);
        if (treeContainer) treeContainer.innerHTML = `<p style="color:red;">Error loading files.</p>`;
        
        if (!isMobile()) {
            const emptyState = document.getElementById('empty-state');
            if (emptyState) emptyState.style.display = 'flex';
        }
    }
}

// --- YEAR DROPDOWN ---
async function setupYearDropdown(subjectName) {
    const WIDGET_URL = `${BASE_URL}/course-card-widgets.csv`;
    try {
        const res = await fetch(WIDGET_URL);
        const text = await res.text();
        const rows = text.split('\n').slice(1);
        const dropdown = document.getElementById('file-year-select');
        const row = rows.find(r => r.split(';')[0]?.trim().toLowerCase() === subjectName.toLowerCase());
        if (!row || !dropdown) return [];
        const years = row.split(';')[5]?.trim().split(',').map(y => y.trim()) || [];
        const lang = getLangFromURL();
        const allYearsLabel = window.I18N_DATA?.['all_years']?.[lang] || 'All Years';
        const yearLabel = window.I18N_DATA?.['year_label']?.[lang] || 'Year';
        dropdown.innerHTML = '';
        if (years.length > 1) dropdown.add(new Option(allYearsLabel, "ALL"));
        years.forEach(y => dropdown.add(new Option(`${y} (${yearLabel} ${y.replace('S','')})`, y)));
        return years;
    } catch (e) { 
        console.error(e); 
        return []; 
    }
}

window.updateFileYear = (year) => {
    localStorage.setItem('selectedYear', year);
    
    const currentSubject = getSubjectFromURL();
    const currentLang = getLangFromURL();
    const newUrl = NONAME.url('files', { subject: currentSubject, lang: currentLang });
    window.history.pushState({}, '', newUrl);
    
    const views = {
        pdf: document.getElementById('pdf-viewer'),
        wiki: document.getElementById('article-viewer'),
        empty: document.getElementById('empty-state')
    };
    
    if (views.pdf) views.pdf.classList.add('hidden');
    if (views.wiki) views.wiki.classList.add('hidden');
    if (views.empty && !isMobile()) views.empty.style.display = 'flex';
    
    document.querySelectorAll('.file-item').forEach(el => el.classList.remove('active'));
    
    window.scrollTo(0, 0);
    const sidebarElement = document.querySelector('.file-tree-content');
    if (sidebarElement) {
        sidebarElement.scrollTop = 0;
    }
    
    loadFiles();
};

// --- PREVIEW LOGIC ---
window.previewFile = (url, element) => {
    const views = {
        pdf: document.getElementById('pdf-viewer'),
        wiki: document.getElementById('article-viewer'),
        empty: document.getElementById('empty-state')
    };

    const isSameFile = views.wiki.getAttribute('data-current-file') === url;

    if (!isSameFile) {
        window.scrollTo(0, 0); 
        if (views.wiki) views.wiki.scrollTop = 0; 
    }

    Object.values(views).forEach(el => {
        if (el) el.classList.add('hidden');
    });
    if (views.empty) views.empty.style.display = 'none';

    document.querySelectorAll('.file-item').forEach(el => el.classList.remove('active'));
    
    if (!element) {
        element = document.querySelector(`.file-item[data-link="${url}"]`);
    }
    
    if (element) {
        element.classList.add('active');
    }

    if (isMobile()) {
        const wrapper = document.querySelector('.explorer-wrapper');
        if (wrapper) wrapper.classList.add('preview-mode');
    }

    const currentSubject = getSubjectFromURL();
    const currentLang = getLangFromURL();
    const fileName = url.split('/').pop();
    const rc = readerCfg();
    const newUrl = rc
        ? NONAME.url(rc.route || 'reader', { book: new URLSearchParams(window.location.search).get('book'), lang: currentLang, file: fileName })
        : NONAME.url('files', { subject: currentSubject, lang: currentLang, file: fileName });
    window.history.pushState({ file: url }, '', newUrl);

    if (url.endsWith('.json')) {
        if (views.wiki) views.wiki.classList.remove('hidden');
        renderWiki(`${BASE_URL}/${articleDataDir()}/${url}?t=${Date.now()}`, url);
    } else {
        if (views.pdf) {
            views.pdf.classList.remove('hidden');
            views.pdf.src = `${BASE_URL}/${url}#toolbar=0`;
        }
    }
};

window.closePreview = () => {
    window.scrollTo(0, 0); 
    const wrapper = document.querySelector('.explorer-wrapper');
    if (wrapper) wrapper.classList.remove('preview-mode');
};

window.backToSubjects = () => {
    const rc = readerCfg();
    if (rc) {
        // Reader mode: back always means back to the Read library.
        window.location.href = NONAME.url(rc.backRoute || 'read', { lang: getLangFromURL() });
        return;
    }
    if (isMobile()) {
        window.closePreview();
    } else {
        const currentLang = getLangFromURL();
        window.location.href = NONAME.url('sbplus', { lang: currentLang }, '#subjects');
    }
};

window.goBackToSubjects = (event) => {
    if (event) event.preventDefault();
    const currentLang = getLangFromURL();
    window.location.href = NONAME.url('sbplus', { lang: currentLang }, '#subjects');
};

// --- WIKI RENDERER ---
async function renderWiki(url, originalFilename) {
    const container = document.getElementById('article-viewer');
    const currentLang = getLangFromURL();
    
    const storedFile = container.getAttribute('data-current-file');
    const storedLang = container.getAttribute('data-current-lang');
    const isLanguageSwitch = (storedFile === originalFilename && storedLang !== currentLang);
    const isSameFile = (storedFile === originalFilename && storedLang === currentLang);

    if (!isSameFile) {
        window.stopAllSimulations();
        window.pendingSims = {};

        container.innerHTML = `
            <div class="article-loading-state">
                <div class="loading-spinner-wrapper">
                    <div class="loading-spinner-circle"></div>
                </div>
                <h3 class="loading-text">Loading article...</h3>
                <p class="loading-subtext">Preparing your content</p>
            </div>
        `;
        
        if (!isLanguageSwitch) {
            window.scrollTo(0, 0);
            container.scrollTop = 0;
        }
    }

    window.quizzes = {}; 
    container.setAttribute('data-current-file', originalFilename);
    container.setAttribute('data-current-lang', currentLang);

    try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`Failed to load: ${res.status}`);
        const data = await res.json();
        await waitForKaTeX();

        const idx = window.currentFilesList.findIndex(f => f.link === originalFilename);
        const prev = window.currentFilesList[idx - 1];
        const next = window.currentFilesList[idx + 1];

        const displayTitle = data[`title_${currentLang}`] || data.title;

        let navHtml = `<div class="article-navigation"><div class="nav-top-row">`;
        navHtml += prev ? `<button class="nav-btn prev" onclick="previewFile('${prev.link}')"><i class="fa-solid fa-arrow-left"></i><div class="nav-info"><span>${getUIString('ui_prev_nav', currentLang)}</span><span class="nav-title">${prev.name}</span></div></button>` : `<div class="nav-spacer"></div>`;
        navHtml += next ? `<button class="nav-btn next" onclick="previewFile('${next.link}')"><div class="nav-info"><span>${getUIString('ui_next_nav', currentLang)}</span><span class="nav-title">${next.name}</span></div><i class="fa-solid fa-arrow-right"></i></button>` : `<div class="nav-spacer"></div>`;
        navHtml += `</div><button class="nav-btn bottom-explorer-btn mobile-only" onclick="backToSubjects()"><i class="fa-solid fa-chevron-left"></i><div class="nav-info"><span>${getUIString('ui_back', currentLang)}</span><span class="nav-title">Explorer</span></div></button></div>`;

        container.innerHTML = `
            <div class="wiki-container">
                <header class="wiki-header">
                    <h1>${parseInlineMath(displayTitle)}</h1>
                    <p class="wiki-meta"><i class="fa-solid fa-clock-rotate-left"></i> Updated: ${data.lastUpdated}</p>
                </header>
                <div class="wiki-body">${data.sections.map((s, i) => renderSection(s, i, currentLang)).join('')}</div>
                <footer class="wiki-footer-area">${navHtml}</footer>
            </div>`;

        data.sections.forEach((s, i) => { 
            if (s.type === 'formula' && s.latex) renderBlockMath(s.latex, `math-${i}`); 
        });
        
        container.querySelectorAll('.quiz-window').forEach(el => {
            window.renderQuizQuestion(el.id);
        });

        container.querySelectorAll('.wiki-diagram').forEach(el => {
            renderDiagram(el.id, currentLang);
        });

        Object.keys(window.pendingSims || {}).forEach((id) => {
            window.bootSimulation(id, window.pendingSims[id], currentLang);
            delete window.pendingSims[id];
        });

    } catch (err) {
        container.innerHTML = `<div class="error-msg">⚠️ ${err.message}</div>`; 
    }
}

// Fetch an article diagram (.svg), inline it so its <text> uses the page font and
// can be localized, then fill each [data-label] from the section's labels map.
async function renderDiagram(elId, lang) {
    const el = document.getElementById(elId);
    const meta = window.diagrams && window.diagrams[elId];
    if (!el || !meta) return;
    try {
        // meta.file may be a bare name (→ articles_data/) or a DB-root-relative path
        // (e.g. "claude generated images/subduction.svg").
        const path = meta.file.includes('/') ? meta.file : `articles_data/${meta.file}`;
        const res = await fetch(`${BASE_URL}/${path}?t=${Date.now()}`);
        if (!res.ok) return;
        const svg = await res.text();
        if (svg.indexOf('<svg') === -1) return;
        el.innerHTML = svg;
        el.querySelectorAll('[data-label]').forEach(t => {
            const set = meta.labels[t.getAttribute('data-label')];
            if (set) t.textContent = set[lang] || set.en || t.textContent;
        });
    } catch (e) { /* leave the diagram blank on failure */ }
}

// ---------------------------------------------------------------------------
// Interactive simulations (self-hosted, code embedded in the article JSON)
// A "simulation" section carries `codeLines` (an array of JS lines forming the
// body of a function that receives a `sim` API). `sim` exposes canvas drawing,
// sliders/toggles/buttons/readouts, a shared `state`, `sim.t(key)` for trilingual
// control labels (section.labels), and `sim.loop(fn)` for the animation frame.
// ---------------------------------------------------------------------------
window.pendingSims = window.pendingSims || {};
window.sims = window.sims || {};

function simLabel(section, key, lang) {
    const set = section.labels && section.labels[key];
    return (set && (set[lang] || set.en)) || key;
}

function stopSimulation(simId) {
    const sim = window.sims[simId];
    if (!sim) return;
    sim._stopped = true;
    if (sim._raf) cancelAnimationFrame(sim._raf);
    const el = document.getElementById(simId);
    if (el) {
        const ctrls = el.querySelector('.sim-controls');
        if (ctrls) ctrls.innerHTML = '';
    }
    delete window.sims[simId];
}
window.stopSimulation = stopSimulation;

window.stopAllSimulations = function () {
    Object.keys(window.sims || {}).forEach(stopSimulation);
    window.pendingSims = {};
};

window.bootSimulation = function (simId, section, lang) {
    const el = document.getElementById(simId);
    if (!el || !section) return;
    const langCode = lang || getLangFromURL();
    const canvas = el.querySelector('canvas');
    const ctrls = el.querySelector('.sim-controls');
    if (!canvas || !ctrls) return;
    ctrls.innerHTML = '';
    const ctx = canvas.getContext('2d');
    const state = {};

    const sim = {
        id: simId,
        lang: langCode,
        canvas,
        ctx,
        state,
        t: (key) => simLabel(section, key, langCode),
        resize(w, h) { canvas.width = w; canvas.height = h; },
        addSlider(opts) {
            const wrap = document.createElement('div');
            wrap.className = 'sim-ctrl';
            const lab = document.createElement('label');
            lab.textContent = sim.t(opts.label);
            const input = document.createElement('input');
            input.type = 'range';
            input.min = opts.min; input.max = opts.max; input.step = opts.step || 1;
            input.value = opts.value;
            const val = document.createElement('span');
            val.className = 'sim-val';
            const fmt = (v) => (opts.unit ? v + ' ' + opts.unit : String(v));
            val.textContent = fmt(opts.value);
            state[opts.key] = opts.value;
            input.addEventListener('input', () => {
                const v = parseFloat(input.value);
                state[opts.key] = v;
                val.textContent = fmt(v);
                if (opts.onchange) opts.onchange(v, state, sim);
            });
            wrap.appendChild(lab); wrap.appendChild(input); wrap.appendChild(val);
            ctrls.appendChild(wrap);
            return input;
        },
        addToggle(opts) {
            const wrap = document.createElement('label');
            wrap.className = 'sim-ctrl sim-toggle';
            const input = document.createElement('input');
            input.type = 'checkbox';
            input.checked = !!opts.checked;
            state[opts.key] = input.checked;
            const span = document.createElement('span');
            span.textContent = sim.t(opts.label);
            input.addEventListener('change', () => {
                state[opts.key] = input.checked;
                if (opts.onchange) opts.onchange(input.checked, state, sim);
            });
            wrap.appendChild(input); wrap.appendChild(span);
            ctrls.appendChild(wrap);
            return input;
        },
        addButton(opts) {
            const wrap = document.createElement('div');
            wrap.className = 'sim-ctrl';
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.textContent = sim.t(opts.label);
            btn.addEventListener('click', () => opts.onclick(state, sim));
            wrap.appendChild(btn);
            ctrls.appendChild(wrap);
            return btn;
        },
        readout(label) {
            const wrap = document.createElement('div');
            wrap.className = 'sim-ctrl';
            const lab = document.createElement('label');
            lab.textContent = sim.t(label);
            const span = document.createElement('span');
            span.className = 'sim-val';
            wrap.appendChild(lab); wrap.appendChild(span);
            ctrls.appendChild(wrap);
            return span;
        },
        loop(fn) { sim._draw = fn; },
        stop() { stopSimulation(simId); },
        size() { return { w: canvas.width, h: canvas.height }; }
    };
    window.sims[simId] = sim;

    try {
        const code = Array.isArray(section.codeLines)
            ? section.codeLines.join('\n')
            : (section.code || '');
        const fn = new Function('sim', code);
        fn(sim);
    } catch (err) {
        console.error('Simulation error in ' + simId, err);
        ctrls.innerHTML = '<span class="sim-val" style="color:var(--bad)">Simulation error</span>';
        return;
    }

    let last = performance.now();
    function frame(now) {
        if (sim._stopped) return;
        const dt = Math.min((now - last) / 1000, 0.05);
        last = now;
        if (sim._draw) {
            try { sim._draw(dt); } catch (e) { console.error('Simulation draw error', e); }
        }
        sim._raf = requestAnimationFrame(frame);
    }
    sim._raf = requestAnimationFrame(frame);
};

// Vocabulary list markup (term/definition pairs, localizable) — used by
// renderSection and rebuilt by updateArticleLanguage on language switch.
function vocabHTML(s, lang) {
    const items = (s.terms || []).map(t => {
        const term = t[`term_${lang}`] || t.term || '';
        const def = t[`definition_${lang}`] || t.definition || '';
        return `<div class="vocab-item"><dt>${parseInlineMath(term)}</dt><dd>${parseInlineMath(def)}</dd></div>`;
    }).join('');
    return `<dl class="vocab-list">${items}</dl>`;
}

// --- SECTION RENDERER ---
function renderSection(s, index, lang) {
    const getField = (base) => s[`${base}_${lang}`] || s[base] || '';
    const heading = getField('heading');
    const content = parseInlineMath(getField('content'));
    const image = getField('image'); // Added image reading here!
    
    let html = `<section class="wiki-section">`;
    if (heading) html += `<h2>${heading}</h2>`;

    // Render the image if it exists, with an optional source credit.
    // Convention: the credit is OPTIONAL for our own images, but REQUIRED for any
    // image that isn't ours — set "imageSource" (and optionally "imageSourceUrl").
    if (image) {
        const imgSrc = image.startsWith('http') ? image : `${BASE_URL}/articles_data/${image}`;
        const srcLabel = getField('imageSource');
        const srcUrl = s.imageSourceUrl || '';
        let credit = '';
        if (srcLabel) {
            const who = srcUrl
                ? `<a href="${srcUrl}" target="_blank" rel="noopener">${srcLabel}</a>`
                : srcLabel;
            credit = `<p class="wiki-image-credit">${getUIString('ui_source', lang)}: ${who}</p>`;
        }
        html += `
            <div class="wiki-image-container">
                <img src="${imgSrc}" alt="${heading || 'Article Image'}" class="wiki-article-img" loading="lazy">
            </div>${credit}`;
    }

    // Inline, translatable SVG diagram. Labels come from the section's `labels`
    // map ({ key: { en, fr, de } }) and are filled per language after inlining.
    if (s.diagram) {
        const dId = `diagram-${index}`;
        window.diagrams = window.diagrams || {};
        window.diagrams[dId] = { file: s.diagram, labels: s.labels || {} };
        html += `<div class="wiki-image-container"><div id="${dId}" class="wiki-diagram"></div></div>`;
    }

    switch (s.type) {
        case 'intro':
        case 'text':
            html += `<p>${content}</p>`; 
            break;
            
        case 'formula':
            if (content) html += `<p>${content}</p>`;
            html += `<div class="math-card" id="math-${index}"></div>`; 
            break;
            
        case 'example':
            html += `<div class="example-box"><strong>${getUIString('ui_example', lang)}:</strong> ${content}</div>`;
            break;

        // --- Read branch section types (books) ---
        case 'quote': {
            const cite = getField('cite');
            html += `<blockquote class="quote-block">${content}${cite ? `<cite>${cite}</cite>` : ''}</blockquote>`;
            break;
        }

        case 'translation':
            html += `<div class="translation-block"><span class="block-tag">${getUIString('ui_translation', lang)}</span><p>${content}</p></div>`;
            break;

        case 'vocabulary':
            html += `<div class="vocab-block"><span class="block-tag">${getUIString('ui_vocabulary', lang)}</span>${vocabHTML(s, lang)}</div>`;
            break;

        case 'scratch':
            const scratchMatch = s.url.match(/projects\/(\d+)/);
            const scratchId = scratchMatch ? scratchMatch[1] : s.url;
            const scratchTitle = getField('widgetTitle') || getField('title') || "Interactive Demo";
            const scratchDesc = getField('description') ? parseInlineMath(getField('description')) : "Click the Green Flag to start.";
            const scratchEmbedUrl = s.turboMode 
                ? `https://turbowarp.org/${scratchId}/embed?turbo` 
                : `https://scratch.mit.edu/projects/${scratchId}/embed`;

            html += `
                <div class="scratch-container" onclick="this.classList.toggle('expanded')">
                    <div class="scratch-frame-wrapper">
                        <iframe src="${scratchEmbedUrl}" allowtransparency="true" frameborder="0" scrolling="no" allowfullscreen></iframe>
                    </div>
                    <div class="scratch-sidebar">
                        <h3>${scratchTitle}</h3>
                        <div class="scratch-description">${scratchDesc}</div>
                        <a href="https://scratch.mit.edu/projects/${scratchId}/" 
                        target="_blank" 
                        class="btn-scratch" 
                        style="margin-top: 15px;" 
                        onclick="event.stopPropagation()">
                            <i class="fa-solid fa-code-branch"></i> View & Remix
                        </a>
                    </div>
                </div>`;
            break;
            
        case 'simulation': {
            const simId = `sim-${index}`;
            const simTitle = getField('title') || 'Simulation';
            const simDesc = getField('description') || '';
            window.pendingSims = window.pendingSims || {};
            window.pendingSims[simId] = s;
            html += `
                <div id="${simId}" class="sim-container">
                    <div class="sim-head">
                        <span class="sim-title">${simTitle}</span>
                        ${simDesc ? `<span class="sim-desc">${simDesc}</span>` : ''}
                    </div>
                    <canvas class="sim-canvas" width="640" height="360"></canvas>
                    <div class="sim-controls"></div>
                </div>`;
            break;
        }

        case 'quiz':
            const qId = `quiz-sec-${index}`; 
            const quizTitle = getField('title') || getUIString('ui_quiz_title', lang);
            const quizDesc = getField('description') || '';
            
            window.quizzes[qId] = { 
                questions: s.questions.map(q => ({
                    question: q[`question_${lang}`] || q.question,
                    options: q[`options_${lang}`] || q.options,
                    correct: q.correct,
                    mode: q.mode,
                    answer: q.answer,
                    pairs: q.pairs,
                    blanks: q.blanks
                })),
                currentQ: 0, 
                score: 0, 
                total: s.questions.length,
                started: false,
                title: quizTitle,
                description: quizDesc
            };
            html += `
                <div id="${qId}" class="quiz-window">
                    <div class="quiz-header hidden">
                        <div class="quiz-progress-text"></div>
                        <div class="quiz-progress-track"><div class="quiz-progress-fill"></div></div>
                    </div>
                    <div class="quiz-body" id="${qId}-body"></div>
                    <div class="quiz-footer">
                        <button class="btn-next hidden" onclick="nextQuestion('${qId}')"></button>
                    </div>
                </div>`;
            break;
    }
    return html + `</section>`;
}

// --- QUIZ LOGIC ---
window.renderQuizQuestion = function(quizId) {
    const data = window.quizzes[quizId];
    if (!data) return;
    
    const lang = getLangFromURL();
    const body = document.getElementById(`${quizId}-body`);
    const container = document.getElementById(quizId);
    const header = container.querySelector('.quiz-header');
    const footer = container.querySelector('.quiz-footer');
    
    if (!data.started) {
        header.classList.add('hidden');
        footer.classList.add('hidden');
        
        body.innerHTML = `
            <div class="quiz-start-screen">
                <div class="quiz-start-icon">
                    <i class="fa-solid fa-brain"></i>
                </div>
                <h2 class="quiz-start-title">${parseInlineMath(data.title)}</h2>
                ${data.description ? `<p class="quiz-start-desc">${parseInlineMath(data.description)}</p>` : ''}
                <div class="quiz-start-stats">
                    <div class="quiz-stat-item">
                        <i class="fa-solid fa-list-check"></i>
                        <span>${data.total} ${getUIString('ui_questions', lang)}</span>
                    </div>
                </div>
                <button class="btn-start-quiz" onclick="startQuiz('${quizId}')">
                    ${getUIString('ui_start_quiz', lang)} <i class="fa-solid fa-play"></i>
                </button>
            </div>
        `;
        return;
    }
    
    header.classList.remove('hidden');
    footer.classList.remove('hidden');
    
    const q = data.questions[data.currentQ];
    const nextBtn = container.querySelector('.btn-next');
    const progressText = container.querySelector('.quiz-progress-text');
    const progressFill = container.querySelector('.quiz-progress-fill');

    const qLabel = getUIString('ui_question', lang);
    if (progressText) progressText.innerText = `${qLabel} ${data.currentQ + 1} / ${data.total}`;
    
    const progressPercent = (data.currentQ / data.total) * 100;
    if (progressFill) progressFill.style.width = `${progressPercent}%`;

    if (nextBtn) {
        nextBtn.classList.remove('hidden');
        nextBtn.innerHTML = `${getUIString('ui_skip', lang)} <i class="fa-solid fa-forward"></i>`;
        nextBtn.dataset.answered = "false";
    }

    if (body) {
        if (q.mode === 'fillblank') {
            body.innerHTML = `
                <h3 class="quiz-question-text">${parseInlineMath(q.question)}</h3>
                <div class="quiz-options-grid">
                    ${q.options.map((opt, i) => `
                        <button class="quiz-option-btn quiz-fill-opt-btn" onclick="checkFillOption('${quizId}', this, ${i})">
                            <span class="quiz-fill-letter">${'ABCDEFGH'[i] || i + 1}</span>
                            <span>${parseInlineMath(opt)}</span>
                        </button>
                    `).join('')}
                </div>
                <div id="${quizId}-fill-feedback" class="quiz-fill-feedback"></div>`;
        } else if (q.mode === 'match') {
            const pairs = q.pairs || [];
            const options = `<option value="">–</option>` +
                pairs.map((p, i) => `<option value="${i}">${parseInlineMath(p.right)}</option>`).join('');
            body.innerHTML = `
                <h3 class="quiz-question-text">${parseInlineMath(q.question)}</h3>
                <div class="quiz-match-rows">
                    ${pairs.map((p, i) => `
                        <div class="quiz-match-row">
                            <span class="quiz-match-left">${parseInlineMath(p.left)}</span>
                            <select id="${quizId}-m${i}" class="quiz-match-select">${options}</select>
                        </div>`).join('')}
                </div>
                <div class="quiz-fill-row">
                    <button class="btn-check-fill" onclick="checkMatch('${quizId}', this)">Check</button>
                </div>
                <div id="${quizId}-fill-feedback" class="quiz-fill-feedback"></div>`;
        } else if (q.mode === 'gapselect') {
            const blanks = q.blanks || [];
            let sentence = parseInlineMath(q.question);
            for (let i = 0; i < blanks.length; i++) {
                const opts = (blanks[i].options || [])
                    .map((o, j) => `<option value="${j}">${parseInlineMath(o)}</option>`)
                    .join('');
                sentence = sentence.replace('___',
                    `<select id="${quizId}-g${i}" class="gap-select"><option value="">–</option>${opts}</select>`);
            }
            body.innerHTML = `
                <h3 class="quiz-question-text">${sentence}</h3>
                <div class="quiz-fill-row">
                    <button class="btn-check-fill" onclick="checkGap('${quizId}', this)">Check</button>
                </div>
                <div id="${quizId}-fill-feedback" class="quiz-fill-feedback"></div>`;
        } else {
            body.innerHTML = `
                <h3 class="quiz-question-text">${parseInlineMath(q.question)}</h3>
                <div class="quiz-options-grid">
                    ${q.options.map((opt, i) => `
                        <button class="quiz-option-btn" onclick="handleAnswer('${quizId}', this, ${i === q.correct})">
                            ${parseInlineMath(opt)}
                        </button>
                    `).join('')}
                </div>`;
        }
    }
};

window.startQuiz = function(quizId) {
    const data = window.quizzes[quizId];
    if (!data) return;
    
    data.started = true;
    renderQuizQuestion(quizId);
};

window.handleAnswer = function(quizId, btn, isCorrect) {
    const data = window.quizzes[quizId];
    const lang = getLangFromURL(); 
    
    const container = document.getElementById(quizId);
    const allBtns = container.querySelectorAll('.quiz-option-btn');
    const nextBtn = container.querySelector('.btn-next');
    const progressFill = container.querySelector('.quiz-progress-fill');
    
    const correctIdx = data.questions[data.currentQ].correct;

    allBtns.forEach(b => {
        b.disabled = true;
        b.classList.add('muted');
    });

    if (isCorrect) {
        data.score++;
        btn.classList.add('correct');
        btn.classList.remove('muted');
        playSound('correct');
    } else {
        btn.classList.add('wrong');
        btn.classList.remove('muted');
        allBtns[correctIdx].classList.add('correct'); 
        allBtns[correctIdx].classList.remove('muted');
        playSound('wrong');
    }

    const completionPercent = ((data.currentQ + 1) / data.total) * 100;
    if (progressFill) progressFill.style.width = `${completionPercent}%`;

    if (nextBtn) {
        nextBtn.dataset.answered = "true";
        if (data.currentQ === data.total - 1) {
            nextBtn.innerHTML = `${getUIString('ui_results', lang)} <i class="fa-solid fa-trophy"></i>`;
        } else {
            nextBtn.innerHTML = `${getUIString('ui_next', lang)} <i class="fa-solid fa-arrow-right"></i>`;
        }
    }
};

/* Matching question mode: pair each left item with the right option via selects,
   then press Check. A wrong match is revealed in place. */
window.checkMatch = function(quizId, btn) {
    const data = window.quizzes[quizId];
    if (!data) return;
    const q = data.questions[data.currentQ];
    const pairs = q.pairs || [];
    const feedback = document.getElementById(quizId + '-fill-feedback');
    if (!btn || btn.disabled) return;

    let correctCount = 0;
    const container = document.getElementById(quizId);
    pairs.forEach((p, i) => {
        const sel = document.getElementById(quizId + '-m' + i);
        if (!sel) return;
        sel.disabled = true;
        const row = sel.closest('.quiz-match-row');
        if (sel.value === String(i)) {
            correctCount++;
            row.classList.add('correct');
        } else {
            row.classList.add('wrong');
            sel.value = String(i); // reveal the right match
        }
    });
    btn.disabled = true;

    const allCorrect = correctCount === pairs.length;
    if (allCorrect) {
        data.score++;
        feedback.innerHTML = '<i class="fa-solid fa-circle-check" style="color:var(--good)"></i> Correct!';
        playSound('correct');
    } else {
        feedback.innerHTML = '<i class="fa-solid fa-circle-xmark" style="color:var(--bad)"></i> ' +
            correctCount + ' / ' + pairs.length + ' correct — the right matches are shown.';
        playSound('wrong');
    }

    const nextBtn = container.querySelector('.btn-next');
    const progressFill = container.querySelector('.quiz-progress-fill');
    const lang = getLangFromURL();
    const completionPercent = ((data.currentQ + 1) / data.total) * 100;
    if (progressFill) progressFill.style.width = `${completionPercent}%`;
    if (nextBtn) {
        nextBtn.dataset.answered = "true";
        if (data.currentQ === data.total - 1) {
            nextBtn.innerHTML = `${getUIString('ui_results', lang)} <i class="fa-solid fa-trophy"></i>`;
        } else {
            nextBtn.innerHTML = `${getUIString('ui_next', lang)} <i class="fa-solid fa-arrow-right"></i>`;
        }
    }
};

/* Fill-in-the-blank question mode: the student taps the answer option (A-D).
   A wrong tap reveals the correct answer; a correct tap scores. */
window.checkFillOption = function(quizId, btn, idx) {
    const data = window.quizzes[quizId];
    if (!data) return;
    const q = data.questions[data.currentQ];
    const feedback = document.getElementById(quizId + '-fill-feedback');
    if (!btn || btn.disabled) return;

    const ansLetter = String(q.answer || '').trim().toUpperCase();
    const ansIdx = 'ABCDEFGH'.indexOf(ansLetter);
    const correct = ('ABCDEFGH'[idx] === ansLetter) ||
        (ansIdx >= 0 && String(q.options[idx]).toLowerCase() === String(q.options[ansIdx]).toLowerCase());

    const container = document.getElementById(quizId);
    container.querySelectorAll('.quiz-option-btn').forEach(b => { b.disabled = true; b.classList.add('muted'); });
    if (correct) {
        data.score++;
        btn.classList.add('correct');
        btn.classList.remove('muted');
        feedback.innerHTML = '<i class="fa-solid fa-circle-check" style="color:var(--good)"></i> Correct!';
        playSound('correct');
    } else {
        btn.classList.add('wrong');
        btn.classList.remove('muted');
        if (ansIdx >= 0) {
            const right = container.querySelectorAll('.quiz-option-btn')[ansIdx];
            right.classList.add('correct');
            right.classList.remove('muted');
        }
        feedback.innerHTML = '<i class="fa-solid fa-circle-xmark" style="color:var(--bad)"></i> Answer: ' +
            ansLetter + ' — ' + (ansIdx >= 0 ? q.options[ansIdx] : '');
        playSound('wrong');
    }

    const nextBtn = container.querySelector('.btn-next');
    const progressFill = container.querySelector('.quiz-progress-fill');
    const lang = getLangFromURL();

    const completionPercent = ((data.currentQ + 1) / data.total) * 100;
    if (progressFill) progressFill.style.width = `${completionPercent}%`;

    if (nextBtn) {
        nextBtn.dataset.answered = "true";
        if (data.currentQ === data.total - 1) {
            nextBtn.innerHTML = `${getUIString('ui_results', lang)} <i class="fa-solid fa-trophy"></i>`;
        } else {
            nextBtn.innerHTML = `${getUIString('ui_next', lang)} <i class="fa-solid fa-arrow-right"></i>`;
        }
    }
};

/* Gap-fill question mode: each ___ in the sentence becomes a dropdown. Pick an
   option for every gap, then press Check. Wrong gaps reveal the right answer. */
window.checkGap = function(quizId, btn) {
    const data = window.quizzes[quizId];
    if (!data) return;
    const q = data.questions[data.currentQ];
    const blanks = q.blanks || [];
    const feedback = document.getElementById(quizId + '-fill-feedback');
    if (!btn || btn.disabled) return;

    const container = document.getElementById(quizId);
    let ok = 0;
    blanks.forEach((b, i) => {
        const sel = document.getElementById(quizId + '-g' + i);
        if (!sel) return;
        sel.disabled = true;
        const chosen = String(b.options[Number(sel.value)] || '');
        if (chosen === String(b.answer)) {
            ok++;
            sel.classList.add('correct');
        } else {
            sel.classList.add('wrong');
            const idx = b.options.indexOf(b.answer);
            if (idx >= 0) sel.value = String(idx);
        }
    });
    btn.disabled = true;

    if (ok === blanks.length) {
        data.score++;
        feedback.innerHTML = '<i class="fa-solid fa-circle-check" style="color:var(--good)"></i> Correct!';
        playSound('correct');
    } else {
        feedback.innerHTML = '<i class="fa-solid fa-circle-xmark" style="color:var(--bad)"></i> ' +
            ok + ' / ' + blanks.length + ' correct — the right answers are shown.';
        playSound('wrong');
    }

    const nextBtn = container.querySelector('.btn-next');
    const progressFill = container.querySelector('.quiz-progress-fill');
    const lang = getLangFromURL();
    const completionPercent = ((data.currentQ + 1) / data.total) * 100;
    if (progressFill) progressFill.style.width = `${completionPercent}%`;
    if (nextBtn) {
        nextBtn.dataset.answered = "true";
        if (data.currentQ === data.total - 1) {
            nextBtn.innerHTML = `${getUIString('ui_results', lang)} <i class="fa-solid fa-trophy"></i>`;
        } else {
            nextBtn.innerHTML = `${getUIString('ui_next', lang)} <i class="fa-solid fa-arrow-right"></i>`;
        }
    }
};

window.nextQuestion = function(quizId) {
    const data = window.quizzes[quizId];
    data.currentQ++;
    if (data.currentQ < data.total) {
        renderQuizQuestion(quizId);
    } else {
        showQuizResults(quizId);
    }
};

window.resetQuiz = function(quizId) {
    const data = window.quizzes[quizId];
    if (!data) return;

    data.currentQ = 0;
    data.score = 0;
    data.started = false;

    const container = document.getElementById(quizId);
    container.innerHTML = `
        <div class="quiz-header hidden">
            <div class="quiz-progress-text"></div>
            <div class="quiz-progress-track">
                <div class="quiz-progress-fill" style="width: 0%"></div>
            </div>
        </div>
        <div class="quiz-body" id="${quizId}-body"></div>
        <div class="quiz-footer">
            <button class="btn-next hidden" onclick="nextQuestion('${quizId}')"></button>
        </div>
    `;

    renderQuizQuestion(quizId);
};

window.showQuizResults = function(quizId) {
    const lang = getLangFromURL();
    const data = window.quizzes[quizId];
    const container = document.getElementById(quizId);
    const percentage = Math.round((data.score / data.total) * 100);
    
    let color = '#e74c3c';
    let msg = getUIString('ui_keep_practicing', lang) || "Keep practicing!";
    
    if (percentage >= 50) { 
        playSound('win'); 
        color = '#f1c40f';
        msg = getUIString('ui_good_job', lang) || "Good job!"; 
    } else {
        playSound('lose');
    }
    
    if (percentage >= 80) { 
        color = '#2ecc71';
        msg = getUIString('ui_outstanding', lang) || "Outstanding!"; 
    }

    const tryAgainLabel = getUIString('ui_try_again', lang) || "Try Again";
    const youGotLabel = getUIString('ui_you_got', lang) || "You got";
    const outOfLabel = getUIString('ui_out_of', lang) || "out of";
    const correctLabel = getUIString('ui_correct', lang) || "correct";

    container.innerHTML = `
        <div class="quiz-results-screen">
            <div class="circular-loader-container">
                <svg class="circular-loader" viewBox="0 0 36 36">
                    <path class="loader-bg" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" />
                    <path class="loader-circle" 
                          stroke="${color}" 
                          stroke-dasharray="0, 100" 
                          d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" />
                </svg>
                <div class="loader-text">0%</div>
            </div>
            <h2>${msg}</h2>
            <p>${youGotLabel} ${data.score} ${outOfLabel} ${data.total} ${correctLabel}.</p>
            <button class="btn-restart" onclick="resetQuiz('${quizId}')">${tryAgainLabel}</button>
        </div>
    `;

    requestAnimationFrame(() => {
        requestAnimationFrame(() => {
            const circle = container.querySelector('.loader-circle');
            const textObj = container.querySelector('.loader-text');

            if (circle) {
                circle.style.strokeDasharray = `${percentage}, 100`;
            }

            if (textObj) {
                const duration = 1500; 
                const startTime = performance.now();

                function updateCounter(currentTime) {
                    const elapsed = currentTime - startTime;
                    const progress = Math.min(elapsed / duration, 1);
                    const easeOut = 1 - Math.pow(1 - progress, 3);
                    const currentVal = Math.floor(easeOut * percentage);
                    
                    textObj.innerText = currentVal + "%";

                    if (progress < 1) {
                        requestAnimationFrame(updateCounter);
                    }
                }
                requestAnimationFrame(updateCounter);
            }
        });
    });
};

// --- MATH UTILITIES ---
function parseInlineMath(text) {
    if (!text) return '';
    return text.replace(/\$([^$]+)\$/g, (match, tex) => {
        try { 
            return katex.renderToString(tex, { throwOnError: false, displayMode: false }); 
        } catch { 
            return match; 
        }
    });
}

function renderBlockMath(tex, elementId) {
    const el = document.getElementById(elementId);
    if (el && window.katex) {
        try { 
            katex.render(tex, el, { displayMode: true, throwOnError: false }); 
        } catch (e) {
            console.error("Math render error:", e);
        }
    }
}

function waitForKaTeX() {
    return new Promise(resolve => {
        if (window.katex) return resolve();
        const check = setInterval(() => { 
            if (window.katex) { 
                clearInterval(check); 
                resolve(); 
            } 
        }, 100);
    });
}

// --- TREE RENDERER ---
function renderTree(structure) {
    let html = '';
    
    Object.keys(structure).forEach(key => {
        if (key === '__FILES__') return;
        
        html += `
            <details class="folder-details" open>
                <summary class="folder-summary">
                    <i class="folder-arrow"></i>
                    <span class="folder-name">${key}</span>
                </summary>
                <div class="folder-content">
                    ${renderTree(structure[key])}
                </div>
            </details>`;
    });
    
    if (structure['__FILES__']) {
        const files = structure['__FILES__'];
        files.forEach((f, index) => {
            const isFirst = index === 0 ? 'is-first' : '';
            const isLast = index === files.length - 1 ? 'is-last' : '';
            const isOnly = files.length === 1 ? 'is-only' : '';

            html += `
                <div class="file-item ${isFirst} ${isLast} ${isOnly}" data-link="${f.link}" onclick="previewFile('${f.link}', this)">
                    <i class="fa-solid fa-circle-check node-icon"></i>
                    <span class="file-name">${f.name}</span>
                </div>`;
        });
    }
    return html;
}

// --- INITIALIZATION ---
document.addEventListener('DOMContentLoaded', () => {
    loadFiles();
});

// Handle browser back/forward buttons
window.addEventListener('popstate', (event) => {
    if (event.state && event.state.file) {
        previewFile(event.state.file);
    } else {
        const views = {
            pdf: document.getElementById('pdf-viewer'),
            wiki: document.getElementById('article-viewer'),
            empty: document.getElementById('empty-state')
        };
        Object.values(views).forEach(el => {
            if (el) el.classList.add('hidden');
        });
        
        if (isMobile()) {
            window.closePreview();
        } else {
            if (views.empty) views.empty.style.display = 'flex';
        }
        
        document.querySelectorAll('.file-item').forEach(el => el.classList.remove('active'));
    }
});
