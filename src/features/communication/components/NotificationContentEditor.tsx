import { useEffect, useState } from 'react';
import { Button, ColorPicker, Flex, Input, Modal, Space } from 'antd';
import { BoldOutlined, ItalicOutlined, LinkOutlined, OrderedListOutlined, UnorderedListOutlined } from '@ant-design/icons';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Color, TextStyle } from '@tiptap/extension-text-style';
import { useTranslation } from 'react-i18next';
import { decodeNotificationContent, encodeNotificationContent, notificationLink } from '@/utils/notificationRichText';

interface Props {
  value?: string;
  onChange?: (value: string) => void;
  readOnly?: boolean;
}

const editorTypography = 'wrap-break-word [&_h2]:text-xl [&_h2]:font-semibold [&_h3]:text-lg [&_h3]:font-semibold [&_ol]:list-decimal [&_ul]:list-disc [&_ol]:ps-6 [&_ul]:ps-6 [&_blockquote]:border-s-2 [&_blockquote]:ps-3 [&_a]:underline [&_a]:text-blue-600';

export default function NotificationContentEditor({ value = '', onChange, readOnly = false }: Readonly<Props>) {
  const { t } = useTranslation();
  const [linkOpen, setLinkOpen] = useState(false);
  const [href, setHref] = useState('');
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        codeBlock: false,
        link: { openOnClick: readOnly, isAllowedUri: (url) => Boolean(notificationLink(url)),
          HTMLAttributes: { target: '_blank', rel: 'noopener noreferrer' } },
      }),
      TextStyle,
      Color,
    ],
    editable: !readOnly,
    content: decodeNotificationContent(value),
    editorProps: { attributes: { 'aria-label': t('inbox_content'), class: 'focus:outline-none' } },
    onUpdate: ({ editor: current }) => onChange?.(current.isEmpty ? '' : encodeNotificationContent(current.getJSON())),
  });
  const active = useEditorState({ editor, selector: ({ editor: current }) => ({
    bold: current?.isActive('bold'), italic: current?.isActive('italic'), heading: current?.isActive('heading'),
    bullets: current?.isActive('bulletList'), ordered: current?.isActive('orderedList'),
  }) });

  useEffect(() => {
    if (!editor) return;
    const current = editor.isEmpty ? '' : encodeNotificationContent(editor.getJSON());
    if (current !== value) editor.commands.setContent(decodeNotificationContent(value), { emitUpdate: false });
  }, [editor, value]);

  if (!editor) return null;
  if (readOnly) return <EditorContent editor={editor} className={editorTypography} />;

  return <div className="rounded-lg border border-slate-200 dark:border-slate-700">
    <Flex gap="small" wrap align="center" className="border-b border-slate-200 p-2 dark:border-slate-700">
      <Space.Compact>
        <Button aria-label={t('inbox_editor_bold')} type={active?.bold ? 'primary' : 'default'}
          icon={<BoldOutlined />} onMouseDown={(event) => event.preventDefault()} onClick={() => editor.chain().focus().toggleBold().run()} />
        <Button aria-label={t('inbox_editor_italic')} type={active?.italic ? 'primary' : 'default'}
          icon={<ItalicOutlined />} onMouseDown={(event) => event.preventDefault()} onClick={() => editor.chain().focus().toggleItalic().run()} />
        <Button type={active?.heading ? 'primary' : 'default'} onMouseDown={(event) => event.preventDefault()}
          onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}>{t('inbox_editor_heading')}</Button>
      </Space.Compact>
      <Space.Compact>
        <Button aria-label={t('inbox_editor_bullets')} type={active?.bullets ? 'primary' : 'default'}
          icon={<UnorderedListOutlined />} onClick={() => editor.chain().focus().toggleBulletList().run()} />
        <Button aria-label={t('inbox_editor_ordered')} type={active?.ordered ? 'primary' : 'default'}
          icon={<OrderedListOutlined />} onClick={() => editor.chain().focus().toggleOrderedList().run()} />
      </Space.Compact>
      <ColorPicker aria-label={t('inbox_editor_color')} allowClear onClear={() => editor.chain().focus().unsetColor().run()}
        onChangeComplete={(color) => editor.chain().focus().setColor(color.toHexString()).run()} />
      <Button icon={<LinkOutlined />} onClick={() => { setHref(editor.getAttributes('link').href ?? ''); setLinkOpen(true); }}>
        {t('inbox_editor_link')}
      </Button>
    </Flex>
    <EditorContent editor={editor} className={editorTypography + ' [&_.tiptap]:min-h-50 [&_.tiptap]:p-3'} />
    <Modal open={linkOpen} title={t('inbox_editor_link')} onCancel={() => setLinkOpen(false)}
      okButtonProps={{ disabled: href.trim() !== '' && !notificationLink(href.trim()) }}
      onOk={() => {
        const link = notificationLink(href.trim());
        const chain = editor.chain().focus().extendMarkRange('link');
        if (link) {
          if (editor.state.selection.empty && !editor.isActive('link')) {
            editor.chain().focus().insertContent({ type: 'text', text: link, marks: [{ type: 'link', attrs: { href: link } }] }).run();
          } else {
            chain.setLink({ href: link }).run();
          }
        } else chain.unsetLink().run();
        setLinkOpen(false);
      }}>
      <Input aria-label={t('inbox_editor_link')} value={href} onChange={(event) => setHref(event.target.value)} placeholder="https://" />
    </Modal>
  </div>;
}