import { BrowserWindow, dialog, ipcMain, type OpenDialogOptions } from 'electron'
import { z } from 'zod'
import { findSourceMatches, stageFiles } from './staging'
import { downloadImages } from './download'

/** Picking images and staging them, before a shelf uploads anything. */
export function registerFileIpc(): void {
  ipcMain.handle('files:choose', async (event): Promise<string[]> => {
    const window = BrowserWindow.fromWebContents(event.sender)
    const options: OpenDialogOptions = {
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif'] }],
    }
    const result = window
      ? await dialog.showOpenDialog(window, options)
      : await dialog.showOpenDialog(options)
    return result.canceled ? [] : result.filePaths
  })

  ipcMain.handle('files:stage', async (_event, paths: unknown) => {
    const parsed = z.array(z.string().min(1)).max(200).safeParse(paths)
    return parsed.success ? stageFiles(parsed.data) : []
  })

  ipcMain.handle('files:source-matches', async (_event, sourceUrl: unknown) => {
    const parsed = z.string().max(2000).safeParse(sourceUrl)
    return parsed.success ? findSourceMatches(parsed.data) : []
  })

  /**
   * Images dragged in from a browser arrive as links, not files — see `main/download.ts`.
   * The addresses come from a page, so they are parsed as URLs before anything fetches
   * them, and the handler answers in the same shape `files:stage` does.
   */
  ipcMain.handle('files:fetch', async (_event, urls: unknown) => {
    const parsed = z.array(z.url()).max(50).safeParse(urls)
    return parsed.success ? downloadImages(parsed.data) : []
  })
}
