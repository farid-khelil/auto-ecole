import React, { FormEvent, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import Sidebar from '../components/Sidebar.tsx';
import Icon from '../components/Icon.tsx';
import { clientService, TRAINING_STAGES, type Client } from '../services/clients';
import { printMedicalCertificate } from '../services/medical-cert';
import '../styles/add-client.css';
import logoImg from '../assets/logo.png';

const clientDocuments = [
	{ id: 'birth-certificate', title: 'شهادة ميلاد' },
	{ id: 'residence-certificate', title: 'شهادة الإقامة' },
	{ id: 'medical-certificate', title: 'شهادة طبية' },
	{ id: 'identity-copy', title: 'نسخة من بطاقة التعريف الوطنية أو رخصة السياقة' },
	{ id: 'identity-photos', title: '6 صور شمسية' },
];

const parentalAuthorization = { id: 'parental-authorization', title: 'تصريح أبوي' };

function getTodayDateString(): string {
	const now = new Date();
	return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function splitFullNameForForm(fullName?: string): { firstName: string; lastName: string } {
	const trimmed = (fullName || '').trim();
	if (!trimmed || trimmed === 'بدون اسم') return { firstName: '', lastName: '' };
	const parts = trimmed.split(/\s+/);
	if (parts.length === 1) return { firstName: parts[0], lastName: '' };
	if (parts.length > 2 && parts[0] === 'عبد') {
		return { firstName: `${parts[0]} ${parts[1]}`, lastName: parts.slice(2).join(' ') };
	}
	if (parts.length > 2 && ['بن', 'أيت', 'بو', 'بل', 'ابن'].includes(parts[parts.length - 2])) {
		return { firstName: parts.slice(0, -2).join(' '), lastName: parts.slice(-2).join(' ') };
	}
	return { firstName: parts[0], lastName: parts.slice(1).join(' ') };
}

function parseDuplicateBirthDate(value?: string): { birthDate: string; isYearOnly: boolean } {
	const trimmed = (value || '').trim();
	if (!trimmed) return { birthDate: '', isYearOnly: false };
	if (/^\d{4}$/.test(trimmed)) return { birthDate: trimmed, isYearOnly: true };
	const xxMatch = trimmed.match(/^(?:xx|XX|00)[/-](?:xx|XX|00)[/-](\d{4})$/);
	if (xxMatch) return { birthDate: xxMatch[1], isYearOnly: true };
	return { birthDate: trimmed, isYearOnly: false };
}

export default function AddClient() {
	const location = useLocation();
	const navigate = useNavigate();
	const duplicateFrom = (location.state as { duplicateFrom?: Client } | null)?.duplicateFrom;
	const initialName = splitFullNameForForm(duplicateFrom?.name);
	const initialBirth = parseDuplicateBirthDate(duplicateFrom?.birthDate);

	const [saved, setSaved] = useState(false);
	const [saveError, setSaveError] = useState('');
	const [isSaving, setIsSaving] = useState(false);
	const [firstName, setFirstName] = useState(initialName.firstName);
	const [lastName, setLastName] = useState(initialName.lastName);
	const [phone, setPhone] = useState(duplicateFrom?.phone || '');
	const [birthDate, setBirthDate] = useState(initialBirth.birthDate);
	const [isYearOnlyBirthDate, setIsYearOnlyBirthDate] = useState(initialBirth.isYearOnly);
	const [birthPlace, setBirthPlace] = useState(duplicateFrom?.birthPlace || '');
	const [email, setEmail] = useState(duplicateFrom?.email || '');
	const [address, setAddress] = useState(duplicateFrom?.address || '');
	const [photo, setPhoto] = useState<string>(duplicateFrom?.photo || duplicateFrom?.attendance?.photo || '');
	const [obtainedCategories, setObtainedCategories] = useState<string[]>(
		() => [...(duplicateFrom?.obtainedCategories || [])],
	);

	// Course/enrollment fields always start fresh when creating or duplicating a client profile
	const [registrationNumber, setRegistrationNumber] = useState('');
	const [training, setTraining] = useState('B');
	const [startDate, setStartDate] = useState(getTodayDateString);
	const [stage, setStage] = useState<string>('قانون المرور');
	const [paidAmount, setPaidAmount] = useState<number>(0);
	const [totalAmount, setTotalAmount] = useState<number>(35000);
	const [receivedDocuments, setReceivedDocuments] = useState<string[]>([]);

	const [isGeneratingMedicalCertificate, setIsGeneratingMedicalCertificate] = useState(false);
	const [medicalCertificateFeedback, setMedicalCertificateFeedback] = useState('');
	const formRef = useRef<HTMLFormElement>(null);
	const photoInputRef = useRef<HTMLInputElement>(null);

	useEffect(() => {
		const nextName = splitFullNameForForm(duplicateFrom?.name);
		const nextBirth = parseDuplicateBirthDate(duplicateFrom?.birthDate);
		setFirstName(nextName.firstName);
		setLastName(nextName.lastName);
		setPhone(duplicateFrom?.phone || '');
		setBirthDate(nextBirth.birthDate);
		setIsYearOnlyBirthDate(nextBirth.isYearOnly);
		setBirthPlace(duplicateFrom?.birthPlace || '');
		setEmail(duplicateFrom?.email || '');
		setAddress(duplicateFrom?.address || '');
		setPhoto(duplicateFrom?.photo || duplicateFrom?.attendance?.photo || '');
		setObtainedCategories([...(duplicateFrom?.obtainedCategories || [])]);
		setRegistrationNumber('');
		setTraining('B');
		setStartDate(getTodayDateString());
		setStage('قانون المرور');
		setPaidAmount(0);
		setTotalAmount(35000);
		setReceivedDocuments([]);
		setSaved(false);
		setSaveError('');
	}, [duplicateFrom, location.key]);

	function handlePhotoSelect(e: React.ChangeEvent<HTMLInputElement>) {
		const file = e.target.files && e.target.files[0];
		if (!file) return;
		if (!file.type.startsWith('image/')) {
			alert('يرجى اختيار ملف صورة صالح.');
			return;
		}
		const reader = new FileReader();
		reader.onload = () => {
			const img = new Image();
			img.onload = () => {
				const maxDim = 600;
				const s = Math.min(1, maxDim / Math.max(img.width, img.height));
				const canvas = document.createElement('canvas');
				canvas.width = Math.round(img.width * s);
				canvas.height = Math.round(img.height * s);
				const ctx = canvas.getContext('2d');
				if (ctx) {
					ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
					setPhoto(canvas.toDataURL('image/jpeg', 0.88));
				}
			};
			img.src = reader.result as string;
		};
		reader.readAsDataURL(file);
		e.target.value = '';
	}

	const now = new Date();
	const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
	const birthDateValue = birthDate && !isYearOnlyBirthDate ? new Date(`${birthDate}T00:00:00`) : null;
	const age = isYearOnlyBirthDate && birthDate
		? now.getFullYear() - parseInt(birthDate, 10)
		: (birthDateValue && !isNaN(birthDateValue.getTime())
			? now.getFullYear() - birthDateValue.getFullYear() - (now < new Date(now.getFullYear(), birthDateValue.getMonth(), birthDateValue.getDate()) ? 1 : 0)
			: null);
	const documentsForClient = age !== null && age < 18 ? [...clientDocuments, parentalAuthorization] : clientDocuments;

	async function submitForm(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setSaveError('');
		setIsSaving(true);
		const fullName = `${firstName.trim()} ${lastName.trim()}`.trim();
		const clientData = {
			registrationNumber: registrationNumber.trim() || undefined,
			name: fullName || 'بدون اسم',
			phone: phone.trim(),
			birthDate,
			birthPlace,
			email,
			address,
			training: training || 'B',
			obtainedCategories,
			registrationDate: startDate || today,
			receivedDocuments,
			documents: documentsForClient,
			paidAmount: Number(paidAmount || 0),
			totalAmount: Number(totalAmount || 0),
			stage: stage || 'قانون المرور',
			photo: photo || undefined,
		};
		try {
			const client = await clientService.create(clientData);
			setSaved(true);
			window.setTimeout(
				() => navigate(`/clients/${client.id}`),
				650
			);
		} catch (error) {
			setSaveError(error instanceof Error ? error.message : 'تعذر حفظ ملف العميل. حاول مرة أخرى.');
		} finally {
			setIsSaving(false);
		}
	}

	function toggleDocument(id: string) {
		setReceivedDocuments((current) => current.includes(id) ? current.filter((documentId) => documentId !== id) : [...current, id]);
	}

	async function handleGenerateMedicalCertificate() {
		const form = formRef.current;
		if (!form) return;

		const trimmedFirst = firstName.trim();
		const trimmedLast = lastName.trim();
		if (!trimmedFirst || !trimmedLast) {
			setMedicalCertificateFeedback('يرجى إدخال الاسم واللقب أولاً لإنشاء الشهادة الطبية.');
			const nameInput = form.elements.namedItem(trimmedFirst ? 'lastName' : 'firstName');
			if (nameInput instanceof HTMLInputElement) nameInput.focus();
			return;
		}

		setMedicalCertificateFeedback('');
		setIsGeneratingMedicalCertificate(true);
		try {
			await printMedicalCertificate({
				lastName: trimmedLast,
				firstName: trimmedFirst,
				birthDate,
				birthPlace,
				address,
				phone,
				email,
			});

			setMedicalCertificateFeedback('تم إرسال الشهادة الطبية للطباعة بنجاح.');
		} catch (error) {
			console.error('Error generating medical certificate PDF:', error);
			setMedicalCertificateFeedback('تعذر إنشاء الشهادة الطبية. حاول مجدداً.');
		} finally {
			setIsGeneratingMedicalCertificate(false);
		}
	}

	return (
		<main className="add-client-page" dir="rtl" lang="ar">
			<Sidebar />
			<section className="add-client-content">
				<div className="add-topbar">
					<div className="breadcrumb">الإدارة / العملاء / <b>عميل جديد</b></div>
					<span className="school-name">
						<img src={logoImg} alt="شعار المدرسة" className="school-logo-img" />
						مدرسة الأمل للسياقة
					</span>
				</div>
				<div className="page-intro">
					<div className="eyebrow">إدارة التسجيلات</div>
					<div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
						<img src={logoImg} alt="شعار مدرسة السياقة" className="page-header-logo" style={{ width: '38px', height: '38px' }} />
						<h1>إضافة عميل جديد</h1>
					</div>
					<p>أدخل معلومات المتدرب، المدفوعات ومرحلة التكوين لإنشاء ملفه ومتابعة تكوينه.</p>
				</div>
				{duplicateFrom && (
					<div className="duplicate-banner" role="status">
						<Icon name="copy" size={18} />
						<div>
							<strong>تكرار بيانات المتدرب: {duplicateFrom.name}</strong>
							<span>تم تعبئة المعلومات الشخصية تلقائياً. يرجى تحديد رقم التسجيل، نوع التكوين، الدفعة والوثائق الخاصة بالملف الجديد.</span>
						</div>
					</div>
				)}
				{saved && <div className="saved">تم حفظ ملف العميل بنجاح. جارٍ الانتقال إلى ملف العميل…</div>}
				{saveError && <div className="saved" role="alert">{saveError}</div>}
				{medicalCertificateFeedback && <div className="certificate-feedback" role="status">{medicalCertificateFeedback}</div>}
				<form ref={formRef} className="client-form" onSubmit={submitForm}>
					<section className="form-card">
						<h2 className="section-title"><span className="section-mark"><Icon name="user" size={18} /></span>المعلومات الشخصية</h2>
						<div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '20px', padding: '12px 16px', background: 'var(--bg-card-alt)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-card)' }}>
							<input
								ref={photoInputRef}
								type="file"
								accept="image/*"
								style={{ display: 'none' }}
								onChange={handlePhotoSelect}
							/>
							<div
								style={{
									width: '64px',
									height: '64px',
									borderRadius: 'var(--radius-sm)',
									border: '1px dashed var(--border-input)',
									background: 'var(--bg-input)',
									display: 'flex',
									alignItems: 'center',
									justifyContent: 'center',
									cursor: 'pointer',
									overflow: 'hidden',
									flex: 'none',
								}}
								onClick={() => photoInputRef.current?.click()}
								title={photo ? 'انقر لتغيير الصورة' : 'انقر لإضافة صورة'}
							>
								{photo ? (
									<img src={photo} alt="صورة المترشح" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
								) : (
									<div style={{ color: 'var(--text-muted)', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
										<Icon name="camera" size={20} />
									</div>
								)}
							</div>
							<div>
								<div style={{ fontSize: '13px', fontWeight: 600, color: '#1e293b' }}>صورة المتدرب الشخصية</div>
								<div style={{ fontSize: '11.5px', color: '#64748b', marginTop: '2px' }}>صورة شمسية تظهر في واجهة البرنامج وملف العميل</div>
								<div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '6px' }}>
									<button
										type="button"
										className="button"
										style={{ padding: '4px 10px', fontSize: '12px' }}
										onClick={() => photoInputRef.current?.click()}
									>
										{photo ? 'تغيير الصورة' : 'اختيار صورة'}
									</button>
									{photo && (
										<button
											type="button"
											className="button"
											style={{ padding: '4px 10px', fontSize: '12px', color: '#ef4444', borderColor: '#fca5a5' }}
											onClick={() => setPhoto('')}
										>
											حذف
										</button>
									)}
								</div>
							</div>
						</div>
						<div className="fields">
							<div className="field">
								<label htmlFor="firstName">الاسم</label>
								<input id="firstName" name="firstName" value={firstName} onChange={(e) => setFirstName(e.target.value)} placeholder="الاسم الكامل" />
							</div>
							<div className="field">
								<label htmlFor="lastName">اللقب</label>
								<input id="lastName" name="lastName" value={lastName} onChange={(e) => setLastName(e.target.value)} placeholder="اللقب" />
							</div>
							<div className="field">
								<label htmlFor="phone">رقم الهاتف</label>
								<input id="phone" name="phone" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="رقم الهاتف" />
							</div>
							<div className="field">
								<div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
									<label htmlFor="birthDate" style={{ margin: 0 }}>تاريخ الميلاد</label>
									<label style={{ fontSize: '11.5px', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '4px', cursor: 'pointer', color: '#64748b' }}>
										<input
											type="checkbox"
											style={{ width: '12px', height: '12px', transform: 'translateY(-1px)' }}
											checked={isYearOnlyBirthDate}
											onChange={(e) => {
												setIsYearOnlyBirthDate(e.target.checked);
												if (e.target.checked && birthDate.length >= 4) {
													setBirthDate(birthDate.slice(0, 4));
												}
											}}
										/>
										<span>سنة فقط </span>
									</label>
								</div>
								{isYearOnlyBirthDate ? (
									<input
										id="birthDate"
										name="birthDate"
										type="text"
										inputMode="numeric"
										placeholder="سنة الميلاد (مثال: 1975)"
										maxLength={4}
										value={birthDate}
										onChange={(event) => setBirthDate(event.target.value.replace(/\D/g, '').slice(0, 4))}
									/>
								) : (
									<input
										id="birthDate"
										name="birthDate"
										type="date"
										value={birthDate}
										onChange={(event) => setBirthDate(event.target.value)}
									/>
								)}
							</div>
							<div className="field">
								<label htmlFor="birthPlace">مكان الميلاد</label>
								<input id="birthPlace" name="birthPlace" value={birthPlace} onChange={(e) => setBirthPlace(e.target.value)} />
							</div>
							<div className="field">
								<label htmlFor="email">البريد الإلكتروني</label>
								<input id="email" name="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="البريد الإلكتروني" />
							</div>
							<div className="field full">
								<label htmlFor="address">العنوان</label>
								<input id="address" name="address" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="العنوان" />
							</div>
						</div>
					</section>

					<section className="form-card">
						<h2 className="section-title"><span className="section-mark"><Icon name="list" size={18} /></span>معلومات التكوين والتقدم</h2>
						<div className="fields">
							<div className="field">
								<label htmlFor="registrationNumber">رقم التسجيل</label>
								<input id="registrationNumber" name="registrationNumber" value={registrationNumber} onChange={(e) => setRegistrationNumber(e.target.value)} />
							</div>
							<div className="field">
								<label htmlFor="training">نوع التكوين</label>
								<select id="training" name="training" value={training} onChange={(e) => setTraining(e.target.value)}>
									<option value="A">A</option>
									<option value="A1">A1</option>
									<option value="B">B</option>
									<option value="BE">BE</option>
									<option value="C1">C1</option>
									<option value="C1E">C1E</option>
									<option value="C">C</option>
									<option value="CE">CE</option>
									<option value="D">D</option>
									<option value="DE">DE</option>
									<option value="F">F</option>
								</select>
							</div>
							<div className="field">
								<label htmlFor="startDate">تاريخ الإيداع</label>
								<input id="startDate" name="startDate" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
							</div>
							<div className="field">
								<label htmlFor="stage">التقدم</label>
								<select
									id="stage"
									value={stage}
									onChange={(e) => setStage(e.target.value)}
								>
									{TRAINING_STAGES.map((st) => (
										<option key={st} value={st}>
											{st}
										</option>
									))}
								</select>
							</div>
							<div className="field full">
								<label>الصنف أو الأصناف المتحصل عليها</label>
								<div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '6px' }}>
									{['A', 'A1', 'B', 'BE', 'C1', 'C1E', 'C', 'CE', 'D', 'DE', 'F'].map((cat) => {
										const isSelected = obtainedCategories.includes(cat);
										return (
											<button
												key={cat}
												type="button"
												onClick={() =>
													setObtainedCategories((prev) =>
														prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
													)
												}
												style={{
													padding: '6px 12px',
													borderRadius: '6px',
													fontSize: '13px',
													fontWeight: 700,
													border: isSelected ? '1.5px solid #25805f' : '1px solid #d5d8e2',
													background: isSelected ? '#e7f6ef' : '#ffffff',
													color: isSelected ? '#25805f' : '#4b5563',
													cursor: 'pointer',
												}}
											>
												{cat}
											</button>
										);
									})}
								</div>
							</div>
						</div>
					</section>

					<section className="form-card">
						<h2 className="section-title"><span className="section-mark"><Icon name="chart" size={18} /></span>الدفع</h2>
						<div className="fields">
							<div className="field">
								<label htmlFor="paidAmount">المبلغ المدفوع (د.ج)</label>
								<input
									id="paidAmount"
									type="number"
									min="0"
									value={paidAmount}
									onChange={(e) => setPaidAmount(Number(e.target.value))}
									placeholder="0"
								/>
							</div>
							<div className="field">
								<label htmlFor="totalAmount">المبلغ الإجمالي (د.ج)</label>
								<input
									id="totalAmount"
									type="number"
									min="0"
									value={totalAmount}
									onChange={(e) => setTotalAmount(Number(e.target.value))}
									placeholder="35000"
								/>
							</div>
							<div className="field full">
								<label>المبلغ المتبقي</label>
								<div style={{ padding: '11px 12px', background: 'var(--bg-card-alt)', border: '1px solid var(--border-card)', borderRadius: 'var(--radius-sm)', fontWeight: 700, color: totalAmount - paidAmount > 0 ? 'var(--danger-text)' : 'var(--success)' }}>
									{new Intl.NumberFormat('ar-DZ').format(Math.max(0, totalAmount - paidAmount))} د.ج
								</div>
							</div>
						</div>
					</section>

					<section className="form-card">
						<div className="documents-title">
							<h2 className="section-title"><span className="section-mark"><Icon name="check" size={18} /></span>وثائق الملف</h2>
							<span className="document-count">{receivedDocuments.filter((id) => documentsForClient.some((document) => document.id === id)).length} / {documentsForClient.length} مستلمة</span>
						</div>
						<div className="documents-list">
							{documentsForClient.map((document) => {
								const isReceived = receivedDocuments.includes(document.id);
								return (
									<label className={`document-item ${isReceived ? 'checked' : ''}`} key={document.id}>
										<input type="checkbox" checked={isReceived} onChange={() => toggleDocument(document.id)} />
										<span className="document-copy"><strong>{document.title}</strong></span>
									</label>
								);
							})}
						</div>
					</section>

					<div className="form-actions">
						<button className="save-button" type="submit" disabled={isSaving}>{isSaving ? 'جارٍ الحفظ…' : 'حفظ العميل'}</button>
						<button
							className="medical-certificate-button"
							type="button"
							onClick={handleGenerateMedicalCertificate}
							disabled={isGeneratingMedicalCertificate}
						>
							<Icon name="print" size={17} />
							{isGeneratingMedicalCertificate ? 'جارٍ إنشاء الشهادة…' : 'شهادة طبية'}
						</button>
						<Link className="cancel-button" to={duplicateFrom ? `/clients/${duplicateFrom.id}` : '/'}>إلغاء</Link>
					</div>
				</form>
			</section>
		</main>
	);
}
