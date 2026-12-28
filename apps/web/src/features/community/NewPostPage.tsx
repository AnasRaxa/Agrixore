import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation } from '@tanstack/react-query';
import { ChevronLeft, Send, ShieldCheck, WifiOff } from 'lucide-react';
import { COMMUNITY_LIMITS, CROPS, POST_TOPICS, type CropId, type FarmerAccountDto, type PostTopic } from '@agrixore/shared';
import { Button } from '../../components/Button';
import { Chip } from '../../components/Chip';
import { Notice } from '../../components/Notice';
import { useSettings } from '../../db/settings';
import { formatNumber } from '../../lib/format';
import { useOnline } from '../../lib/online';
import { DistrictSelect, PhotoPicker, inputClass, useAccount, type PickedPhoto } from '../market';
import { TOPIC_ICONS } from './parts';
import { communityErrorKey, createPost, useRefreshCommunity } from './usePosts';

function PostForm({ account }: { account: FarmerAccountDto }) {
  const { t } = useTranslation();
  const lang = useSettings((s) => s.language);
  const myCrops = useSettings((s) => s.crops);
  const navigate = useNavigate();
  const online = useOnline();
  const refresh = useRefreshCommunity();
  const [topic, setTopic] = useState<PostTopic>('field');
  const [crop, setCrop] = useState<CropId | null>(() => (myCrops.length === 1 ? (myCrops[0] ?? null) : null));
  const [districtId, setDistrictId] = useState(account.districtId);
  const [text, setText] = useState('');
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [problem, setProblem] = useState(false);

  const send = useMutation({
    mutationFn: () =>
      createPost(
        { text: text.trim(), topic, ...(crop ? { cropId: crop } : {}), districtId },
        photos.flatMap((p) => (p.kind === 'new' ? [p.photo.base64] : [])),
      ),
    onSuccess: (post) => {
      void refresh();
      navigate(`/community/post/${post.id}`, { replace: true });
    },
  });
  const left = COMMUNITY_LIMITS.text - text.length;

  return (
    <form
      noValidate
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        const bad = text.trim().length < 2;
        setProblem(bad);
        if (!bad) send.mutate();
      }}
    >
      <Notice icon={<ShieldCheck aria-hidden="true" className="size-5" />}>{t('community.form.rules')}</Notice>

      <fieldset>
        <legend className="mb-2 font-semibold">{t('community.form.topic')}</legend>
        <div className="flex flex-wrap gap-2">
          {POST_TOPICS.map((p) => {
            const Icon = TOPIC_ICONS[p];
            return <Chip key={p} selected={topic === p} onClick={() => setTopic(p)}><Icon aria-hidden="true" className="size-4" />{t(`community.topic.${p}`)}</Chip>;
          })}
        </div>
      </fieldset>

      <div>
        <label htmlFor="post-text" className="mb-1 block font-semibold">{t('community.form.text')}</label>
        <textarea
          id="post-text"
          dir="auto"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setProblem(false);
          }}
          maxLength={COMMUNITY_LIMITS.text}
          rows={5}
          placeholder={t(`community.form.placeholder.${topic}`)}
          aria-invalid={problem}
          aria-describedby="post-text-hint"
          className={inputClass}
        />
        <p id="post-text-hint" className="mt-1 text-sm text-muted">{t('community.form.left', { n: formatNumber(left, lang) })}</p>
        {problem && <p role="alert" className="mt-1 text-sm font-semibold text-clay">{t('community.form.textEmpty')}</p>}
      </div>

      <fieldset>
        <legend className="mb-2 font-semibold">{t('community.form.crop')}</legend>
        <div className="flex flex-wrap gap-2">
          <Chip selected={crop === null} onClick={() => setCrop(null)}>{t('community.form.noCrop')}</Chip>
          {CROPS.map((c) => <Chip key={c} selected={crop === c} onClick={() => setCrop(c)}>{t(`crops.${c}`)}</Chip>)}
        </div>
      </fieldset>

      <DistrictSelect id="post-district" value={districtId} onChange={setDistrictId} label={t('community.form.district')} className="sm:max-w-xs" />

      <PhotoPicker value={photos} onChange={setPhotos} hint={t('community.form.photosHint', { max: COMMUNITY_LIMITS.maxPhotos })} />
      <p className="text-sm text-muted">{t('community.form.photoPrivacy')}</p>

      {!online && <Notice icon={<WifiOff aria-hidden="true" className="size-5" />}>{t('community.form.offline')}</Notice>}
      {send.isError && <Notice tone="warn">{t(communityErrorKey(send.error))}</Notice>}
      <Button type="submit" className="w-full sm:w-auto" disabled={!online || send.isPending}>
        <Send aria-hidden="true" className="size-5 rtl:-scale-x-100" />{send.isPending ? t('community.form.sending') : t('community.form.send')}
      </Button>
    </form>
  );
}

export function NewPostPage() {
  const { t } = useTranslation();
  const location = useLocation();
  const { ready, account } = useAccount();
  if (!ready) return <p role="status" className="py-10 text-center text-muted">{t('common.loading')}</p>;
  if (!account) return <Navigate to={`/market/account?next=${encodeURIComponent(location.pathname)}`} replace />;
  return (
    <section className="mx-auto max-w-2xl space-y-4 pt-2">
      <Link to="/community" className="inline-flex min-h-12 items-center gap-1 font-semibold text-leaf"><ChevronLeft aria-hidden="true" className="size-5 rtl:rotate-180" />{t('community.back')}</Link>
      <h1 className="text-2xl font-bold text-canopy">{t('community.form.title')}</h1>
      <PostForm account={account} />
    </section>
  );
}
