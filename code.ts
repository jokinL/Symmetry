// SYMMETRY CORE - v2.3.23 (FULL INTEGRAL)

const STRINGS = {
    UI: { TITLE: "Symmetry" },
    MESSAGES: { SUCCESS_SAVE: "Collection saved.", SUCCESS_UPDATE: "Collection updated.", SUCCESS_DELETE: "Collection deleted." }
};

interface SymmetryCollection {
    id: string;
    name: string;
    pages: string[];
    isStandard: boolean;
}

const STANDARD_LIBRARY: SymmetryCollection[] = [
    { id: 'std_product_design', name: 'Product Design (Symmetry)', pages: ['Cover 📘', 'Discovery 🧭', 'Research 🔬', 'Ideation 💡', 'Components 🧱', 'Designs 🎨', 'Prototype 📱', 'Archive 📦'], isStandard: true },
    { id: 'std_ux_audit', name: 'UX Audit (Symmetry)', pages: ['Cover 📘', 'Audit Info ℹ️', 'Screens 📱', 'Analysis 🧐', 'Recommendations 💡', 'Report 📊'], isStandard: true },
    { id: 'std_layer_library', name: 'Layer Library (Symmetry)', pages: ['Tokens 🎨', 'Icons 💎', 'Components 🧱', 'Patterns 🧩', 'Documentation 📖', 'Sandpit 🏗️'], isStandard: true }
];

const SYSTEM_NAMES = new Set(STANDARD_LIBRARY.flatMap(lib => lib.pages.map(p => p.toLowerCase())));

figma.showUI(__html__, { width: 300, height: 450, title: STRINGS.UI.TITLE });

function normalizeName(name: string): string {
    return name.toLowerCase().replace(/\(review\)/g, "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
}

async function loadCollections(): Promise<SymmetryCollection[]> {
    const stored = await figma.clientStorage.getAsync('symmetry_collections');
    const userCols = stored ? JSON.parse(stored) : [];
    return [...STANDARD_LIBRARY, ...userCols];
}

figma.ui.onmessage = async (msg: { type: string, payload: any }) => {
    switch (msg.type) {
        case 'apply-collection': {
            const { pages: newPageNames, id: collectionId } = msg.payload;
            const defaultPattern = /^(page|página)\s*\d+$/i;

            const originalPages = [...figma.root.children];
            const toRemove: PageNode[] = [];
            const toKeep: PageNode[] = [];

            for (const page of originalPages) {
                const nameLow = page.name.trim().toLowerCase();
                const isDefault = defaultPattern.test(nameLow);
                const isSystem = SYSTEM_NAMES.has(nameLow);
                const isEmpty = page.children.length === 0;

                if (isEmpty && (isDefault || isSystem)) {
                    toRemove.push(page);
                } else {
                    toKeep.push(page);
                }
            }

            const createdPages: PageNode[] = [];
            let namesToCreate = [...newPageNames];

            if (toRemove.length > 0) {
                const first = toRemove.shift()!;
                first.name = namesToCreate.shift()!;
                createdPages.push(first);
                figma.currentPage = first;
            }

            for (const name of namesToCreate) {
                const p = figma.createPage();
                p.name = name;
                createdPages.push(p);
            }

            for (const p of toKeep) {
                const nameNorm = normalizeName(p.name);
                const isLibraryName = newPageNames.map((n: string) => normalizeName(n)).includes(nameNorm);
                const isFigmaDefault = defaultPattern.test(p.name.trim());

                if (!isLibraryName && isFigmaDefault) {
                    if (!p.name.includes("(review)")) p.name = `${p.name} (review)`;
                }
                figma.root.appendChild(p);
            }

            [...createdPages].reverse().forEach(p => figma.root.insertChild(0, p));

            for (const p of toRemove) {
                try { if (p.id !== figma.currentPage.id) p.remove(); } catch (e) { }
            }

            figma.root.setPluginData('activeCollectionId', collectionId);
            await updateUI();
            break;
        }

        case 'create-collection': {
            const collections = await loadCollections();
            const stored = await figma.clientStorage.getAsync('symmetry_collections');
            const userCols = stored ? JSON.parse(stored) : [];

            let baseName = msg.payload.name;
            let finalName = baseName;
            let counter = 1;

            const nameExists = (n: string) => collections.some(c => c.name.toLowerCase() === n.toLowerCase());
            while (nameExists(finalName)) {
                finalName = `${baseName} ${counter}`;
                counter++;
            }

            const newCol = {
                id: `user_${Date.now()}`,
                name: finalName,
                pages: figma.root.children
                    .filter(p => !p.name.includes("(review)"))
                    .map(p => p.name),
                isStandard: false
            };
            userCols.push(newCol);
            await figma.clientStorage.setAsync('symmetry_collections', JSON.stringify(userCols));
            figma.root.setPluginData('activeCollectionId', newCol.id);
            await updateUI();
            figma.notify(`Library "${finalName}" captured!`);
            break;
        }

        case 'update-collection': {
            const stored = await figma.clientStorage.getAsync('symmetry_collections');
            let userCols = stored ? JSON.parse(stored) : [];
            const index = userCols.findIndex((c: any) => c.id === msg.payload.id);
            if (index !== -1) {
                userCols[index].pages = figma.root.children
                    .filter(p => !p.name.includes("(review)"))
                    .map(p => p.name);
                await figma.clientStorage.setAsync('symmetry_collections', JSON.stringify(userCols));
                await updateUI();
                figma.notify(STRINGS.MESSAGES.SUCCESS_UPDATE);
            }
            break;
        }

        case 'delete-collection': {
            const stored = await figma.clientStorage.getAsync('symmetry_collections');
            let userCols = stored ? JSON.parse(stored) : [];
            userCols = userCols.filter((c: any) => c.id !== msg.payload.id);
            await figma.clientStorage.setAsync('symmetry_collections', JSON.stringify(userCols));
            await updateUI();
            figma.notify(STRINGS.MESSAGES.SUCCESS_DELETE);
            break;
        }
    }
};

async function updateUI() {
    const collections = await loadCollections();
    const activeId = figma.root.getPluginData('activeCollectionId') || null;
    const pages = figma.root.children;
    const defaultPattern = /^(page|página)\s*\d+$/i;

    const hasUserContent = pages.some(p => {
        const isNotDefaultName = !defaultPattern.test(p.name.trim());
        const hasObjects = p.children.length > 0;
        return isNotDefaultName || hasObjects;
    });

    let currentStatus: 'none' | 'new' | 'synced' | 'modified' = hasUserContent ? 'new' : 'none';

    if (activeId) {
        const activeCol = collections.find(c => c.id === activeId);
        if (activeCol) {
            const normalizedCol = activeCol.pages.map(p => normalizeName(p));
            const currentClean = pages.filter(p => !p.name.includes("(review)")).map(p => normalizeName(p.name));

            const isMatch = normalizedCol.length === currentClean.length &&
                normalizedCol.every((name, i) => name === currentClean[i]);

            if (isMatch) {
                currentStatus = 'synced';
            } else {
                currentStatus = activeCol.isStandard ? 'new' : 'modified';
            }
        }
    }

    figma.ui.postMessage({
        type: 'update-state',
        payload: {
            collections: collections || [],
            status: currentStatus,
            activeCollectionId: activeId
        }
    });
}

figma.on("documentchange", () => updateUI());
updateUI();
