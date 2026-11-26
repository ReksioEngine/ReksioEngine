import { DisplayType, Type } from './index'
import { CanvasObserverDefinition } from '../../fileFormats/cnv/types'
import { loadTexture } from '../../filesystem/assetsLoader'
import { Point, Rectangle } from 'pixi.js'
import { method, double, int } from '../../common/types'
import { AdvancedSprite } from '../rendering'
import { assert } from '../../common/errors'
import { buildImage } from '../../fileFormats/img'
import { logger } from '../logging'

export class CanvasObserver extends Type<CanvasObserverDefinition> {
    @method()
    async SETBACKGROUND(filename: string) {
        const relativePath = await this.engine.currentScene?.getRelativePath(filename)
        const texture = await loadTexture(this.engine.filesystem, relativePath!)
        if (texture == null) {
            throw new Error(`Cannot load image '${filename}'`)
        }

        this.engine.rendering.setBackground(texture)
    }

    @method()
    REFRESH() {
        this.engine.rendering.redrawAll()
    }

    @method()
    REMOVE(objectName: string) {
        const object = this.engine.getObject(objectName)
        if (object == null || !(object instanceof DisplayType)) {
            return
        }

        const renderObject = object.getRenderObject()
        if (renderObject != null) {
            this.engine.rendering.removeFromStage(renderObject)
        }
    }

    @method()
    GETGRAPHICSAT(
        x: int,
        y: int,
        onlyVisible: boolean = false,
        minZ: int = Number.MIN_SAFE_INTEGER,
        maxZ: int = Number.MAX_SAFE_INTEGER,
        ignoreAlpha: boolean = false
    ): string | null {
        const point = new Point(x, y)

        for (let i = this.engine.app.stage.children.length - 1; i >= 0; i--) {
            const renderObject = this.engine.app.stage.children[i]
            if (!(renderObject instanceof AdvancedSprite)) {
                continue
            }

            if (onlyVisible && !renderObject.visible) {
                continue
            }

            const position = renderObject.getGlobalPosition()
            if (position === null) {
                continue
            }

            const containsPoint = renderObject.containsPoint(point, !ignoreAlpha)
            if (containsPoint && renderObject.zIndex >= minZ && renderObject.zIndex <= maxZ) {
                const object: DisplayType<any> | null = this.engine.scopeManager.find(
                    (key: string, obj) => obj instanceof DisplayType && obj.getRenderObject() === renderObject
                )
                if (object === null) {
                    continue
                }
                return object.name
            }
        }

        return null
    }

    @method()
    async SAVE(
        filename: string,
        scaleX: double,
        scaleY: double,
        left: int = 0,
        top: int = 0,
        right: int = 0,
        bottom: int = 0
    ) {
        assert(this.engine.currentScene !== null)
        const rectangle =
            right !== left && bottom !== top
                ? new Rectangle(left, top, right - left, bottom - top)
                : new Rectangle(0, 0, this.engine.app.view.width, this.engine.app.view.height)

        const renderer = this.engine.app.renderer
        let pixels: Uint8Array | Uint8ClampedArray
        let width: number
        let height: number

        if (scaleX === 1 && scaleY === 1) {
            pixels = renderer.extract.pixels(this.engine.app.stage, rectangle)
            width = Math.round(rectangle.width * renderer.resolution)
            height = Math.round(rectangle.height * renderer.resolution)
        } else {
            const originalCanvas = renderer.extract.canvas(this.engine.app.stage, rectangle)

            const scaledCanvas = document.createElement('canvas')
            scaledCanvas.width = Math.trunc(originalCanvas.width * scaleX)
            scaledCanvas.height = Math.trunc(originalCanvas.height * scaleY)
            const scaledCanvasCtx = scaledCanvas.getContext('2d')
            assert(scaledCanvasCtx !== null)

            scaledCanvasCtx.scale(scaleX, scaleY)
            scaledCanvasCtx.drawImage(originalCanvas as CanvasImageSource, 0, 0)

            pixels = scaledCanvasCtx.getImageData(0, 0, scaledCanvas.width, scaledCanvas.height).data
            width = scaledCanvas.width
            height = scaledCanvas.height
        }

        const imgFile = buildImage(
            {
                bpp: 16,
                positionX: 0,
                positionY: 0,
                compressionType: 0,
                width,
                height,
                imageLen: -1,
                alphaLen: -1,
            },
            pixels
        )

        const virtualPath = await this.engine.currentScene.getRelativePath(filename)
        logger.debug(`Saving canvas to "${virtualPath}"`, {
            observer: this,
        })

        await this.engine.filesystem.saveFile(virtualPath, imgFile)
    }
}
