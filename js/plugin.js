const state = {
    plugin: null,
    smartFolders: [],
    roots: [],
    byId: new Map(),
    childrenByParent: new Map(),
    parentById: new Map(),
    selectedIds: new Set(),
    destination: '',
    isExporting: false,
    missingPathDebugLogged: false,
};

const dom = {};

function cacheDom() {
    dom.tree = document.querySelector('#smartFolderTree');
    dom.log = document.querySelector('#log');
    dom.status = document.querySelector('#status');
    dom.selectionCount = document.querySelector('#selectionCount');
    dom.exportCount = document.querySelector('#exportCount');
    dom.destinationLabel = document.querySelector('#destinationLabel');
    dom.refreshButton = document.querySelector('#refreshButton');
    dom.selectAllButton = document.querySelector('#selectAllButton');
    dom.selectNoneButton = document.querySelector('#selectNoneButton');
    dom.destinationButton = document.querySelector('#destinationButton');
    dom.exportButton = document.querySelector('#exportButton');
    dom.includeEmptyFolders = document.querySelector('#includeEmptyFolders');
    dom.openWhenDone = document.querySelector('#openWhenDone');
}

function setStatus(message, type = '') {
    dom.status.textContent = message;
    dom.status.className = `status ${type}`.trim();
}

function log(message, type = '') {
    const line = document.createElement('div');
    line.className = `log-line ${type}`.trim();
    line.textContent = message;
    dom.log.appendChild(line);
    dom.log.scrollTop = dom.log.scrollHeight;
}

function clearLog() {
    dom.log.innerHTML = '';
}

function setBusy(isBusy) {
    state.isExporting = isBusy;
    dom.refreshButton.disabled = isBusy;
    dom.selectAllButton.disabled = isBusy;
    dom.selectNoneButton.disabled = isBusy;
    dom.destinationButton.disabled = isBusy;
    dom.exportButton.disabled = isBusy || !canExport();
}

function canExport() {
    return Boolean(state.destination) && state.selectedIds.size > 0 && !state.isExporting;
}

function updateControls() {
    dom.selectionCount.textContent = `${state.selectedIds.size} selected`;
    dom.destinationLabel.textContent = state.destination || 'No export destination selected';
    dom.exportButton.disabled = !canExport();
}

function sanitizeName(name, fallback = 'Untitled') {
    const cleaned = String(name || fallback)
        .replace(/[\\/:*?"<>|]/g, '-')
        .replace(/[\u0000-\u001f]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/[. ]+$/g, '')
        .replace(/^\.+$/, '');

    const safeName = cleaned || fallback;

    if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(safeName)) {
        return `${safeName}-file`.slice(0, 140);
    }

    return safeName.slice(0, 140);
}

function getUniqueName(baseName, usedNames) {
    let candidate = baseName;
    let index = 2;

    while (usedNames.has(candidate.toLowerCase())) {
        candidate = `${baseName} ${index}`;
        index += 1;
    }

    usedNames.add(candidate.toLowerCase());
    return candidate;
}

function getUniqueFileName(item, path, usedNames) {
    const sourceExt = path.extname(getItemSourcePath(item) || '');
    const rawExt = item.ext ? `.${String(item.ext).replace(/^\./, '')}` : sourceExt;
    const ext = rawExt || '';
    const fallbackBase = item.filePath ? path.basename(item.filePath, sourceExt) : item.id;
    let base = sanitizeName(item.name || fallbackBase, item.id || 'file');

    if (ext && base.toLowerCase().endsWith(ext.toLowerCase())) {
        base = base.slice(0, -ext.length);
    }

    let candidate = `${base}${ext}`;
    let index = 2;

    while (usedNames.has(candidate.toLowerCase())) {
        candidate = `${base} ${index}${ext}`;
        index += 1;
    }

    usedNames.add(candidate.toLowerCase());
    return candidate;
}

function sortByName(items) {
    return [...items].sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
}

function flattenSmartFolders(smartFolders, parentId = '') {
    const flattened = [];

    for (const folder of smartFolders || []) {
        if (folder.id) {
            state.parentById.set(folder.id, folder.parent || parentId || '');
        }

        flattened.push(folder);

        if (Array.isArray(folder.children) && folder.children.length) {
            flattened.push(...flattenSmartFolders(folder.children, folder.id));
        }
    }

    return flattened;
}

function buildSmartFolderTree(smartFolders) {
    state.byId = new Map();
    state.childrenByParent = new Map();

    for (const folder of smartFolders) {
        state.byId.set(folder.id, folder);
        const parent = getFolderParentId(folder);

        if (!state.childrenByParent.has(parent)) {
            state.childrenByParent.set(parent, []);
        }

        state.childrenByParent.get(parent).push(folder);
    }

    for (const [parent, children] of state.childrenByParent.entries()) {
        state.childrenByParent.set(parent, sortByName(children));
    }

    state.roots = sortByName(smartFolders.filter((folder) => {
        const parent = getFolderParentId(folder);
        return !parent || !state.byId.has(parent);
    }));
}

function getFolderParentId(folder) {
    return state.parentById.get(folder.id) || folder.parent || '';
}

function renderTree() {
    dom.tree.innerHTML = '';

    if (!state.smartFolders.length) {
        const empty = document.createElement('div');
        empty.className = 'empty';
        empty.textContent = 'No Smart Folders found in this library.';
        dom.tree.appendChild(empty);
        updateControls();
        return;
    }

    for (const root of state.roots) {
        renderTreeRow(root, 0);
    }

    updateControls();
}

function renderTreeRow(folder, depth) {
    const row = document.createElement('label');
    row.className = 'tree-row';
    row.style.paddingLeft = `${8 + depth * 18}px`;

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = state.selectedIds.has(folder.id);
    checkbox.addEventListener('change', () => {
        if (checkbox.checked) {
            addFolderAndDescendants(folder.id, state.selectedIds);
        } else {
            removeFolderAndDescendants(folder.id, state.selectedIds);
        }
        renderTree();
        updateControls();
    });

    const name = document.createElement('span');
    name.className = 'folder-name';
    name.title = folder.name || '';
    name.textContent = folder.name || 'Untitled Smart Folder';

    const meta = document.createElement('span');
    meta.className = 'folder-meta';
    meta.textContent = Number.isFinite(folder.imageCount) ? String(folder.imageCount) : '';

    row.append(checkbox, name, meta);
    dom.tree.appendChild(row);

    const children = state.childrenByParent.get(folder.id) || [];
    for (const child of children) {
        renderTreeRow(child, depth + 1);
    }
}

async function loadSmartFolders() {
    if (!window.eagle || !eagle.smartFolder) {
        setStatus('Open this plugin inside Eagle 4.0 build22 or later to load Smart Folders.', 'error');
        dom.tree.innerHTML = '<div class="empty">Eagle Smart Folder API is not available in this preview.</div>';
        updateControls();
        return;
    }

    setBusy(true);
    setStatus('Loading Smart Folders...');

    try {
        state.parentById = new Map();
        state.smartFolders = flattenSmartFolders(await eagle.smartFolder.getAll());
        buildSmartFolderTree(state.smartFolders);
        state.selectedIds.clear();
        renderTree();
        setStatus(`Loaded ${state.smartFolders.length} Smart Folder${state.smartFolders.length === 1 ? '' : 's'}. Tick a Smart Folder to include its hierarchy.`, 'success');
    } catch (error) {
        console.error(error);
        setStatus(`Could not load Smart Folders: ${error.message}`, 'error');
        dom.tree.innerHTML = '<div class="empty">Smart Folders could not be loaded.</div>';
    } finally {
        setBusy(false);
        updateControls();
    }
}

function addFolderAndDescendants(folderId, selectedIds) {
    selectedIds.add(folderId);

    const children = state.childrenByParent.get(folderId) || [];
    for (const child of children) {
        addFolderAndDescendants(child.id, selectedIds);
    }
}

function removeFolderAndDescendants(folderId, selectedIds) {
    selectedIds.delete(folderId);

    const children = state.childrenByParent.get(folderId) || [];
    for (const child of children) {
        removeFolderAndDescendants(child.id, selectedIds);
    }
}

async function chooseDestination() {
    if (!window.eagle || !eagle.dialog) {
        setStatus('Destination picker is available only inside Eagle.', 'error');
        return;
    }

    try {
        const result = await eagle.dialog.showOpenDialog({
            title: 'Choose Export Destination',
            buttonLabel: 'Use This Folder',
            properties: ['openDirectory', 'createDirectory'],
        });

        if (!result.canceled && result.filePaths && result.filePaths[0]) {
            state.destination = result.filePaths[0];
            updateControls();
            setStatus('Destination selected.', 'success');
        }
    } catch (error) {
        console.error(error);
        setStatus(`Could not choose destination: ${error.message}`, 'error');
    }
}

function getSelectedFoldersInTreeOrder() {
    const selected = [];

    function walk(folder) {
        if (state.selectedIds.has(folder.id)) {
            selected.push(folder);
        }

        const children = state.childrenByParent.get(folder.id) || [];
        for (const child of children) {
            walk(child);
        }
    }

    for (const root of state.roots) {
        walk(root);
    }

    return selected;
}

function getFolderDepth(folder) {
    let depth = 0;
    let parentId = getFolderParentId(folder);

    while (parentId && state.byId.has(parentId)) {
        depth += 1;
        parentId = getFolderParentId(state.byId.get(parentId));
    }

    return depth;
}

function buildFolderPathMap(path, exportRoot) {
    const folderPathById = new Map();
    const namesByParent = new Map();

    function walk(folder, parentPath) {
        const parentKey = getFolderParentId(folder);
        const usedNames = namesByParent.get(parentKey) || new Set();
        namesByParent.set(parentKey, usedNames);

        const folderName = getUniqueName(sanitizeName(folder.name, 'Smart Folder'), usedNames);
        const folderPath = path.join(parentPath, folderName);
        folderPathById.set(folder.id, folderPath);

        const children = state.childrenByParent.get(folder.id) || [];
        for (const child of children) {
            walk(child, folderPath);
        }
    }

    for (const root of state.roots) {
        walk(root, exportRoot);
    }

    return folderPathById;
}

function createExportRoot(path) {
    const now = new Date();
    const stamp = [
        now.getFullYear(),
        String(now.getMonth() + 1).padStart(2, '0'),
        String(now.getDate()).padStart(2, '0'),
        String(now.getHours()).padStart(2, '0'),
        String(now.getMinutes()).padStart(2, '0'),
        String(now.getSeconds()).padStart(2, '0'),
    ].join('-');

    return path.join(state.destination, `Eagle Smart Folder Export ${stamp}`);
}

async function getSmartFolderItems(folder) {
    const smartFolder = await getSmartFolderInstance(folder);

    if (!hasSmartFolderConditions(smartFolder)) {
        return [];
    }

    let items = await smartFolder.getItems({
        fields: ['id', 'name', 'ext'],
    });

    if (items.some((item) => !getItemSourcePath(item)) && window.eagle && eagle.item) {
        items = await hydrateItemsWithSourcePaths(items);
    }

    return items;
}

async function copyAssignedItems({ fs, path, folder, folderPath, items, includeEmptyFolders }) {
    if (!items.length && !includeEmptyFolders) {
        log(`Skipped empty folder: ${folder.name}`);
        return { copied: 0, missing: 0, total: 0 };
    }

    await fs.mkdir(folderPath, { recursive: true });

    if (!items.length) {
        log(`Created empty folder: ${folder.name}`);
        return { copied: 0, missing: 0, total: 0 };
    }

    const usedFileNames = new Set();
    let copied = 0;
    let missing = 0;

    for (const item of items) {
        const sourcePath = getItemSourcePath(item);

        if (!sourcePath) {
            missing += 1;
            logMissingPath(item);
            continue;
        }

        const targetName = getUniqueFileName(item, path, usedFileNames);
        const targetPath = path.join(folderPath, targetName);

        try {
            await copyPath(fs, path, sourcePath, targetPath);
            copied += 1;
        } catch (error) {
            missing += 1;
            log(`Could not copy "${item.name || item.id}": ${error.message}`, 'error');
        }
    }

    log(`Exported ${copied}/${items.length} item${items.length === 1 ? '' : 's'}: ${folder.name}`);
    return { copied, missing, total: items.length };
}

async function buildDeepestItemAssignments(folders) {
    const assignments = new Map();
    const folderStats = new Map();

    for (let index = 0; index < folders.length; index += 1) {
        const folder = folders[index];
        const depth = getFolderDepth(folder);
        const items = await getSmartFolderItems(folder);

        folderStats.set(folder.id, {
            matched: items.length,
            assigned: 0,
        });

        for (const item of items) {
            if (!item.id) {
                continue;
            }

            const existing = assignments.get(item.id);

            if (!existing || depth > existing.depth || (depth === existing.depth && index > existing.order)) {
                assignments.set(item.id, {
                    item,
                    folder,
                    depth,
                    order: index,
                });
            }
        }
    }

    for (const assignment of assignments.values()) {
        const stat = folderStats.get(assignment.folder.id);

        if (stat) {
            stat.assigned += 1;
        }
    }

    return { assignments, folderStats };
}

function groupAssignmentsByFolder(assignments) {
    const itemsByFolderId = new Map();

    for (const assignment of assignments.values()) {
        const folderId = assignment.folder.id;

        if (!itemsByFolderId.has(folderId)) {
            itemsByFolderId.set(folderId, []);
        }

        itemsByFolderId.get(folderId).push(assignment.item);
    }

    return itemsByFolderId;
}

function hasSmartFolderConditions(folder) {
    return Array.isArray(folder.conditions) && folder.conditions.some((condition) => {
        return Array.isArray(condition.rules) && condition.rules.length > 0;
    });
}

function logMissingPath(item) {
    log(`Missing file path for item: ${item.name || item.id}`, 'error');

    if (state.missingPathDebugLogged) {
        return;
    }

    state.missingPathDebugLogged = true;
    const keys = Object.keys(item || {});
    const pathLikeKeys = keys.filter((key) => /path|url|file|metadata|thumb/i.test(key));
    log(`First missing-path item keys: ${keys.join(', ') || '(none)'}`, 'error');

    if (pathLikeKeys.length) {
        for (const key of pathLikeKeys) {
            log(`${key}: ${String(item[key] || '')}`, 'error');
        }
    }
}

async function getSmartFolderInstance(folder) {
    return eagle.smartFolder.getById(folder.id);
}

function getItemSourcePath(item) {
    if (item.filePath) {
        return item.filePath;
    }

    if (item.fileURL) {
        try {
            const { fileURLToPath } = require('url');
            return fileURLToPath(item.fileURL);
        } catch (error) {
            return '';
        }
    }

    return '';
}

async function hydrateItemsWithSourcePaths(items) {
    const itemIds = items.map((item) => item.id).filter(Boolean);

    if (!itemIds.length) {
        return items;
    }

    try {
        const fullItems = await eagle.item.getByIds(itemIds);
        const fullItemsById = new Map(fullItems.map((item) => [item.id, item]));

        return items.map((item) => fullItemsById.get(item.id) || item);
    } catch (error) {
        log(`Could not load full item paths: ${error.message}`, 'error');
        return items;
    }
}

async function copyPath(fs, path, sourcePath, targetPath) {
    const stats = await fs.stat(sourcePath);

    if (!stats.isDirectory()) {
        await fs.copyFile(sourcePath, targetPath);
        return;
    }

    await fs.mkdir(targetPath, { recursive: true });
    const entries = await fs.readdir(sourcePath, { withFileTypes: true });

    for (const entry of entries) {
        const sourceEntry = path.join(sourcePath, entry.name);
        const targetEntry = path.join(targetPath, entry.name);

        if (entry.isDirectory()) {
            await copyPath(fs, path, sourceEntry, targetEntry);
        } else if (entry.isFile()) {
            await fs.copyFile(sourceEntry, targetEntry);
        }
    }
}

async function exportSelected() {
    if (!canExport()) {
        updateControls();
        return;
    }

    const fs = require('fs').promises;
    const path = require('path');
    const selectedFolders = getSelectedFoldersInTreeOrder();
    const includeEmptyFolders = dom.includeEmptyFolders.checked;
    const exportRoot = createExportRoot(path);
    const folderPathById = buildFolderPathMap(path, exportRoot);

    clearLog();
    setBusy(true);
    dom.exportCount.textContent = 'Exporting';
    setStatus('Exporting selected Smart Folders...');
    log(`Export root: ${exportRoot}`);

    let copied = 0;
    let missing = 0;
    let total = 0;

    try {
        await fs.mkdir(exportRoot, { recursive: true });
        setStatus('Resolving deepest Smart Folder matches...');
        const { assignments, folderStats } = await buildDeepestItemAssignments(selectedFolders);
        const itemsByFolderId = groupAssignmentsByFolder(assignments);
        log(`Resolved ${assignments.size} unique item${assignments.size === 1 ? '' : 's'} from overlapping Smart Folders.`);

        for (let index = 0; index < selectedFolders.length; index += 1) {
            const folder = selectedFolders[index];
            const folderPath = folderPathById.get(folder.id);
            dom.exportCount.textContent = `${index + 1}/${selectedFolders.length}`;
            const assignedItems = itemsByFolderId.get(folder.id) || [];
            const stats = folderStats.get(folder.id);

            if (stats && stats.matched !== assignedItems.length) {
                const moved = stats.matched - assignedItems.length;
                log(`${folder.name}: ${assignedItems.length}/${stats.matched} item${stats.matched === 1 ? '' : 's'} assigned here; ${moved} placed deeper.`);
            }

            const result = await copyAssignedItems({
                fs,
                path,
                folder,
                folderPath,
                items: assignedItems,
                includeEmptyFolders,
            });

            copied += result.copied;
            missing += result.missing;
            total += result.total;
        }

        const message = `Finished: copied ${copied}/${total} item${total === 1 ? '' : 's'} across ${selectedFolders.length} Smart Folder${selectedFolders.length === 1 ? '' : 's'}.`;
        setStatus(missing ? `${message} ${missing} issue${missing === 1 ? '' : 's'} logged.` : message, missing ? '' : 'success');
        dom.exportCount.textContent = 'Done';

        if (dom.openWhenDone.checked && eagle.shell) {
            await eagle.shell.showItemInFolder(exportRoot);
        }
    } catch (error) {
        console.error(error);
        log(error.stack || error.message, 'error');
        setStatus(`Export failed: ${error.message}`, 'error');
        dom.exportCount.textContent = 'Failed';
    } finally {
        setBusy(false);
        updateControls();
    }
}

function bindEvents() {
    dom.refreshButton.addEventListener('click', loadSmartFolders);
    dom.selectAllButton.addEventListener('click', () => {
        state.selectedIds = new Set(state.smartFolders.map((folder) => folder.id));
        renderTree();
    });
    dom.selectNoneButton.addEventListener('click', () => {
        state.selectedIds.clear();
        renderTree();
    });
    dom.destinationButton.addEventListener('click', chooseDestination);
    dom.exportButton.addEventListener('click', exportSelected);
}

async function init(plugin = null) {
    state.plugin = plugin;
    cacheDom();
    bindEvents();
    updateControls();
    await loadSmartFolders();
}

function initWhenReady(plugin = null) {
    if (document.readyState === 'loading') {
        window.addEventListener('DOMContentLoaded', () => init(plugin), { once: true });
        return;
    }

    init(plugin);
}

if (window.eagle) {
    eagle.onPluginCreate(initWhenReady);
    eagle.onPluginRun(() => {
        if (!state.smartFolders.length) {
            loadSmartFolders();
        }
    });
    eagle.onLibraryChanged(() => {
        state.destination = '';
        clearLog();
        loadSmartFolders();
    });
} else {
    initWhenReady();
}
