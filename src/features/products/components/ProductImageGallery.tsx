import React, { useEffect, useRef, useState } from 'react';
import { Button, Carousel, Empty, Image, Spin, theme } from 'antd';
import type { CarouselRef } from 'antd/es/carousel';
import { ExpandOutlined, LeftOutlined, PictureOutlined, RightOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import './ProductImageGallery.css';

interface ProductImageGalleryProps {
  images: string[];
  productName: string;
  loading?: boolean;
  error?: boolean;
}

export const ProductImageGallery: React.FC<ProductImageGalleryProps> = ({ images, productName, loading, error }) => {
  const { t } = useTranslation();
  const { token } = theme.useToken();
  const carouselRef = useRef<CarouselRef>(null);
  const thumbnailRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const galleryKey = images.join('|');
  const pointerOrigin = useRef<{ x: number; y: number } | null>(null);
  const dragged = useRef(false);

  useEffect(() => {
    setActiveIndex(0);
    setPreviewOpen(false);
    setFailedImages({});
    carouselRef.current?.goTo(0, true);
  }, [galleryKey]);

  useEffect(() => {
    const button = thumbnailRefs.current[activeIndex];
    const strip = button?.parentElement;
    if (button && strip) {
      const left = button.offsetLeft;
      if (left < strip.scrollLeft || left + button.offsetWidth > strip.scrollLeft + strip.clientWidth)
        strip.scrollTo({ left: Math.max(0, left - (strip.clientWidth - button.offsetWidth) / 2), behavior: 'smooth' });
    }
  }, [activeIndex]);

  const selectImage = (index: number) => {
    setActiveIndex(index);
    carouselRef.current?.goTo(index);
  };
  const imageAlt = (index: number) => t('sp_image_alt', { name: productName, index: index + 1 });

  return (
    <section
      className="product-image-gallery"
      aria-label={t('sp_images_title')}
      style={
        {
          '--gallery-border': token.colorBorderSecondary,
          '--gallery-primary': token.colorPrimary,
          '--gallery-surface': token.colorFillAlter,
          '--gallery-text': token.colorText,
          '--gallery-muted': token.colorTextSecondary,
        } as React.CSSProperties
      }
    >
      <div className="product-image-gallery__heading">
        <span>{t('sp_images_title')}</span>
        {images.length > 0 && (
          <span className="product-image-gallery__counter" aria-live="polite" aria-atomic="true">
            {activeIndex + 1} / {images.length}
          </span>
        )}
      </div>
      {images.length === 0 ? (
        <div className="product-image-gallery__empty">
          {loading ? (
            <Spin />
          ) : (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={t(error ? 'sp_image_unavailable' : 'sp_images_empty')}
            />
          )}
        </div>
      ) : (
        <Image.PreviewGroup
          items={images}
          preview={{ open: previewOpen, onOpenChange: setPreviewOpen, current: activeIndex, onChange: selectImage }}
        >
          <div
            className="product-image-gallery__frame"
            onPointerDownCapture={(event) => {
              pointerOrigin.current = { x: event.clientX, y: event.clientY };
              dragged.current = false;
            }}
            onPointerMoveCapture={(event) => {
              const origin = pointerOrigin.current;
              if (origin && (Math.abs(event.clientX - origin.x) > 6 || Math.abs(event.clientY - origin.y) > 6))
                dragged.current = true;
            }}
            onPointerUpCapture={() => {
              pointerOrigin.current = null;
            }}
            onPointerCancelCapture={() => {
              pointerOrigin.current = null;
              dragged.current = true;
            }}
            onClickCapture={(event) => {
              // Kéo chuyển ảnh không được kích hoạt thao tác bấm phóng to.
              if (dragged.current && event.detail > 0) {
                event.preventDefault();
                event.stopPropagation();
              }
            }}
          >
            <Carousel
              ref={carouselRef}
              dots={false}
              draggable
              swipeToSlide
              infinite={images.length > 1}
              speed={globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0 : 500}
              beforeChange={(_current, next) => setActiveIndex(next)}
            >
              {images.map((src, index) => (
                <div key={src}>
                  <div className="product-image-gallery__slide">
                    {failedImages[src] ? (
                      <div className="product-image-gallery__unavailable">
                        <PictureOutlined />
                        <span>{t('sp_image_unavailable')}</span>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="product-image-gallery__image-button"
                        aria-label={`${t('sp_image_preview')}: ${imageAlt(index)}`}
                        tabIndex={activeIndex === index ? 0 : -1}
                        onClick={() => {
                          selectImage(index);
                          setPreviewOpen(true);
                        }}
                      >
                        <img
                          src={src}
                          alt={imageAlt(index)}
                          draggable={false}
                          loading={index === 0 ? 'eager' : 'lazy'}
                          onError={() => setFailedImages((previous) => ({ ...previous, [src]: true }))}
                        />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </Carousel>
            {images.length > 1 && (
              <>
                <Button
                  className="product-image-gallery__previous"
                  shape="circle"
                  icon={<LeftOutlined />}
                  aria-label={t('sp_image_previous')}
                  onClick={() => carouselRef.current?.prev()}
                />
                <Button
                  className="product-image-gallery__next"
                  shape="circle"
                  icon={<RightOutlined />}
                  aria-label={t('sp_image_next')}
                  onClick={() => carouselRef.current?.next()}
                />
              </>
            )}
            <Button
              className="product-image-gallery__zoom"
              icon={<ExpandOutlined />}
              size="small"
              disabled={Boolean(failedImages[images[activeIndex]])}
              onClick={() => setPreviewOpen(true)}
            >
              {t('sp_image_preview')}
            </Button>
          </div>
          {images.length > 1 && (
            <fieldset className="product-image-gallery__thumbnails" aria-label={t('sp_image_thumbnails')}>
              {images.map((src, index) => (
                <button
                  key={src}
                  ref={(element) => {
                    thumbnailRefs.current[index] = element;
                  }}
                  type="button"
                  aria-label={imageAlt(index)}
                  aria-pressed={activeIndex === index}
                  className="product-image-gallery__thumbnail"
                  onClick={() => selectImage(index)}
                >
                  {failedImages[src] ? (
                    <PictureOutlined />
                  ) : (
                    <img
                      src={src}
                      alt=""
                      draggable={false}
                      loading="lazy"
                      onError={() => setFailedImages((previous) => ({ ...previous, [src]: true }))}
                    />
                  )}
                </button>
              ))}
            </fieldset>
          )}
        </Image.PreviewGroup>
      )}
    </section>
  );
};
