import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from 'electron'
import type { LogEntry, PostAppApi, PreferencesInput } from '../shared/api'

/**
 * The bridge. Nothing but these functions crosses into the page — no `ipcRenderer`, no
 * `require`, no keys — so the renderer's whole vocabulary is `PostAppApi`.
 *
 * `pathForFile` is the one that isn't a channel: a dropped `File` stopped carrying
 * `.path` in Electron 32, and `webUtils.getPathForFile` is the replacement. It has to be
 * called on this side, synchronously, while the `File` object still exists.
 */
const api: PostAppApi = {
  getStatus: () => ipcRenderer.invoke('app:status'),
  activate: (key, passphrase) => ipcRenderer.invoke('app:activate', key, passphrase),
  deactivate: () => ipcRenderer.invoke('app:deactivate'),
  savePreferences: (preferences: PreferencesInput) =>
    ipcRenderer.invoke('app:save-preferences', preferences),
  chooseFiles: () => ipcRenderer.invoke('files:choose'),
  stageFiles: (paths) => ipcRenderer.invoke('files:stage', paths),
  fetchImages: (urls) => ipcRenderer.invoke('files:fetch', urls),
  findSourceMatches: (sourceUrl) => ipcRenderer.invoke('files:source-matches', sourceUrl),
  pathForFile: (file: File) => webUtils.getPathForFile(file),
  listTags: () => ipcRenderer.invoke('tags:list'),
  clearTagCache: () => ipcRenderer.invoke('tags:clear-cache'),
  listRules: (kind) => ipcRenderer.invoke('rules:list', kind),
  saveRule: (kind, tag, names) => ipcRenderer.invoke('rules:save', kind, tag, names),
  listFormSections: () => ipcRenderer.invoke('sections:list'),
  saveFormSections: (edit) => ipcRenderer.invoke('sections:save', edit),
  createTag: (name, category, sectionId) =>
    ipcRenderer.invoke('tags:create', name, category, sectionId),
  renameTag: (id, name) => ipcRenderer.invoke('tags:rename', id, name),
  setTagCategory: (id, category) => ipcRenderer.invoke('tags:set-category', id, category),
  setTagFormSection: (id, sectionId) => ipcRenderer.invoke('tags:set-section', id, sectionId),
  setTagMark: (id, mark) => ipcRenderer.invoke('tags:set-mark', id, mark),
  deleteTag: (id) => ipcRenderer.invoke('tags:delete', id),
  openExternal: (url) => ipcRenderer.invoke('shell:open-external', url),
  getSiteState: () => ipcRenderer.invoke('site:state'),
  saveSiteState: (input) => ipcRenderer.invoke('site:save', input),
  listCollections: (force) => ipcRenderer.invoke('collections:list', force === true),
  createCollection: (input, parentId) =>
    ipcRenderer.invoke('collections:create', input, parentId ?? null),
  editCollection: (id, input) => ipcRenderer.invoke('collections:edit', id, input),
  setCollectionParent: (id, parentId) =>
    ipcRenderer.invoke('collections:set-parent', id, parentId),
  deleteCollection: (id) => ipcRenderer.invoke('collections:delete', id),
  listCollectionPosts: (options) => ipcRenderer.invoke('collections:posts', options),
  listCollectionTags: (collectionId) => ipcRenderer.invoke('collections:tags', collectionId),
  listCollectionPostTags: (postId) => ipcRenderer.invoke('collections:post-tags', postId),
  createCollectionTag: (collectionId, input) =>
    ipcRenderer.invoke('collections:create-tag', collectionId, input),
  editCollectionTag: (id, input) => ipcRenderer.invoke('collections:edit-tag', id, input),
  deleteCollectionTag: (id) => ipcRenderer.invoke('collections:delete-tag', id),
  tagCollectionPosts: (request) => ipcRenderer.invoke('collections:tag-posts', request),
  uploadToCollection: (request) => ipcRenderer.invoke('collections:upload', request),
  saveCollectionPost: (request) => ipcRenderer.invoke('collections:save-post', request),
  moveCollectionPosts: (ids, collectionId, tagIds) =>
    ipcRenderer.invoke('collections:move-posts', ids, collectionId, tagIds),
  deleteCollectionPost: (id) => ipcRenderer.invoke('collections:delete-post', id),
  rebuildCollectionThumbnail: (id) => ipcRenderer.invoke('collections:rebuild-thumbnail', id),
  exportSettings: () => ipcRenderer.invoke('settings:export'),
  importSettings: () => ipcRenderer.invoke('settings:import'),
  openDataFolder: () => ipcRenderer.invoke('shell:open-data-folder'),
  listLogs: () => ipcRenderer.invoke('logs:list'),
  clearLogs: () => ipcRenderer.invoke('logs:clear'),
  // The one push from main. The event object stays on this side: it carries `sender`, which
  // is a way back into `ipcRenderer`.
  onLogEntry: (listener) => {
    const handler = (_event: IpcRendererEvent, entry: LogEntry) => listener(entry)
    ipcRenderer.on('activity:entry', handler)
    return () => ipcRenderer.removeListener('activity:entry', handler)
  },
}

contextBridge.exposeInMainWorld('api', api)
