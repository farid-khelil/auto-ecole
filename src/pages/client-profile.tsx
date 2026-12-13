import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import Sidebar from '../components/Sidebar.tsx';
import Icon from '../components/Icon.tsx';
import DocumentPreviewModal from '../components/DocumentPreviewModal.tsx';
import ProfileHeader from '../components/client-profile/ProfileHeader';
import ProfileMainContent, { type HistoryFilter } from '../components/client-profile/ProfileMainContent';
import { clientService, TRAINING_STAGES, type Client } from '../services/clients';
import { getNextStage } from '../services/candidates-lists';
import { createInitialAttendanceCard, getLatestExam, type AttendanceCard as AttendanceCardType } from '../services/attendance';
import { downloadMedicalCertificatePdf, generateMedicalCertificatePdf, type MedicalCertData } from '../services/medical-cert';
import { getConvocationLetterHtml, downloadConvocationLetter, hourToArabic } from '../services/convocation-letter';
import { getTransferRequestHtml, downloadTransferRequest, splitClientName } from '../services/transfer-request';
import { getEvaluationCardHtml, downloadEvaluationCard, formatEvaluationBirth, formatEvaluationDate } from '../services/evaluation-card';
import { getClientTransmittalLetterHtml, downloadClientTransmittalLetter } from '../services/transmittal-letter';
import '../styles/client-profile.css';
import '../styles/payments.css';
import '../styles/candidates-list.css';

const TRAINING_OPTIONS = ['A', 'A1', 'B', 'BE', 'C1', 'C1E', 'C', 'CE', 'D', 'DE', 'F'];
const PROFILE_ICON = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAACXBIWXMAAAsTAAALEwEAmpwYAAABb0lEQVR4nO2VS0oDQRCGPxV0YXTl4w7mEMasRRMfeATRhboRCa40Kx/nEHdKPIb43krIAXxGERdGpeAP9GZmMpMeUJgPajV/1V/dU90NGRn/kDGgClwB74pLYBcYTdt8AWgCPwHxCsylaf4toxNgEhhUFIBTfWsB5TS2vSmDzRDdljQvwIjPBqrOyqOoSbvjs4FrFbVtj2JKWhtMb7ypaK4D7ZC09su88RyjgWFpn3w2cKGiNu1RFKU999nAtoraUYviTNqKzwbGgUcVtqMWREWaBx1dr5SBLxnUNO05RdFZuWlKpMS8brqgq7glTSrMAPch5u0wzbRP4x7gwDG4AdaACectyAPrwK009mbsKbdrDlX0E1gGekO09m1FWsvZ79a85Jh3cg23KThNzCY1HwAaKmIrj8uqcutAf5IGlpx/HrbtQfQBd6qxmKSBYyXbwCVlQzWOkiTXlWzTnpS8czRj8xHjBYx6mq1WRsbf5BdeuXgU/C/QAwAAAABJRU5ErkJggg==';

function formatDate(value?: string) {
	if (!value) return 'غير محدد';
	return new Intl.DateTimeFormat('ar-DZ', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${value}T00:00:00`));
}

function formatCurrency(amount?: number) {
	const num = Number(amount ?? 0);
	return new Intl.NumberFormat('ar-DZ').format(num) + ' د.ج';
}


function toClient(data: Partial<Client>, id: string): Client {
	const paid = Number(data.paidAmount ?? 0);
	const total = Number(data.totalAmount ?? 35000);
	const stage = data.stage || 'قانون المرور';
	const attendance = data.attendance || createInitialAttendanceCard(data.registrationDate);
	const photo = data.photo || attendance.photo || '';

	return {
		id: data.id || id,
		registrationNumber: data.registrationNumber || '',
		name: data.name || 'بدون اسم',
		phone: data.phone || '',
		birthDate: data.birthDate || '',
		birthPlace: data.birthPlace || '',
		email: data.email || '',
		address: data.address || '',
		training: data.training || 'B',
		obtainedCategories: data.obtainedCategories || [],
		registrationDate: data.registrationDate || '',
		receivedDocuments: data.receivedDocuments || [],
		documents: data.documents || [],
		paidAmount: paid,
		totalAmount: total,
		stage,
		attendance,
		color: data.color || '#e8e5ff',
		history: data.history || [],
		photo,
	};
}

function hasNewlyPassedExam(
	previousAttendance?: AttendanceCardType,
	nextAttendance?: AttendanceCardType
): boolean {
	const nextExams = nextAttendance?.exams || [];
	const prevExams = previousAttendance?.exams || [];
	return nextExams.some((exam, index) => {
		if (exam.observation !== 'ناجح') return false;
		const previousExam =
			prevExams.find((prev) => prev.num === exam.num) ?? prevExams[index];
		return previousExam?.observation !== 'ناجح';
	});
}

function editableValues(client: Client) {
	return JSON.stringify({
		registrationNumber: client.registrationNumber || '',
		name: client.name,
		phone: client.phone,
		birthDate: client.birthDate,
		birthPlace: client.birthPlace || '',
		email: client.email,
		address: client.address,
		training: client.training,
		obtainedCategories: [...(client.obtainedCategories || [])].sort(),
		registrationDate: client.registrationDate,
		paidAmount: Number(client.paidAmount ?? 0),
		totalAmount: Number(client.totalAmount ?? 0),
		stage: client.stage || 'قانون المرور',
		receivedDocuments: [...(client.receivedDocuments || [])].sort(),
		attendance: client.attendance,
		photo: client.photo || client.attendance?.photo || '',
	});
}

export default function ClientProfile() {
	const location = useLocation();
	const navigate = useNavigate();
	const { id = '' } = useParams();
	const [client, setClient] = useState<Client | null>(null);
	const [draft, setDraft] = useState<Client | null>(null);
	const [isEditing, setIsEditing] = useState(false);
	const [isSaving, setIsSaving] = useState(false);
	const [saveError, setSaveError] = useState('');
	const [activeMainTab, setActiveMainTab] = useState<'profile' | 'attendance' | 'history'>('profile');
	const [advanceNotice, setAdvanceNotice] = useState('');

	// Payment Modal State (must be before any early return)
	const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
	const [paymentAmountInput, setPaymentAmountInput] = useState('');
	const [paymentMethod, setPaymentMethod] = useState<'cash' | 'transfer' | 'cheque'>('cash');
	const [paymentNote, setPaymentNote] = useState('');
	const [paymentToast, setPaymentToast] = useState('');
	const [historyFilter, setHistoryFilter] = useState<HistoryFilter>('all');
	const [isNoteModalOpen, setIsNoteModalOpen] = useState(false);
	const [noteText, setNoteText] = useState('');
	const [isSavingNote, setIsSavingNote] = useState(false);

	// Archive State
	const [isArchiveModalOpen, setIsArchiveModalOpen] = useState(false);
	const [archiveYearInput, setArchiveYearInput] = useState<number>(new Date().getFullYear());
	const [isArchivingOrRestoring, setIsArchivingOrRestoring] = useState(false);
	const [archiveToast, setArchiveToast] = useState('');

	// Convocation (إستدعاء) State
	const convocationFrameRef = useRef<HTMLIFrameElement>(null);
	const [isConvocationModalOpen, setIsConvocationModalOpen] = useState(false);
	const [convocationNumber, setConvocationNumber] = useState('2026/88');
	const [convocationIssuedDate, setConvocationIssuedDate] = useState(() => new Date().toISOString().slice(0, 10));
	const [convocationExamDate, setConvocationExamDate] = useState('');
	const [convocationTime, setConvocationTime] = useState('08:00');

	// Transfer Request (طلب تحويل) State
	const transferFrameRef = useRef<HTMLIFrameElement>(null);
	const [isTransferModalOpen, setIsTransferModalOpen] = useState(false);
	const [transferNumber, setTransferNumber] = useState('02');
	const [transferYear, setTransferYear] = useState(() => new Date().getFullYear().toString());
	const [transferFrom, setTransferFrom] = useState('بوطيبة محمد');
	const [transferTo, setTransferTo] = useState('');
	const [transferLastName, setTransferLastName] = useState('');
	const [transferFirstName, setTransferFirstName] = useState('');
	const [transferBirth, setTransferBirth] = useState('');
	const [transferRegNum, setTransferRegNum] = useState('');
	const [transferReason, setTransferReason] = useState('');
	const [transferDate, setTransferDate] = useState(() => new Date().toISOString().slice(0, 10));

	// Medical Certificate (شهادة طبية) State
	const medicalFrameRef = useRef<HTMLIFrameElement>(null);
	const [isMedicalModalOpen, setIsMedicalModalOpen] = useState(false);
	const [medicalPdfUrl, setMedicalPdfUrl] = useState<string | null>(null);
	const [isMedicalPdfLoading, setIsMedicalPdfLoading] = useState(false);
	const [medicalLastName, setMedicalLastName] = useState('');
	const [medicalFirstName, setMedicalFirstName] = useState('');
	const [medicalBirthDate, setMedicalBirthDate] = useState('');
	const [medicalBirthPlace, setMedicalBirthPlace] = useState('');
	const [medicalAddress, setMedicalAddress] = useState('');
	const [medicalPhone, setMedicalPhone] = useState('');
	const [medicalEmail, setMedicalEmail] = useState('');

	// Evaluation Card (بطاقة تقييم) State
	const evaluationFrameRef = useRef<HTMLIFrameElement>(null);
	const [isEvaluationModalOpen, setIsEvaluationModalOpen] = useState(false);
	const [evaluationName, setEvaluationName] = useState('');
	const [evaluationBirth, setEvaluationBirth] = useState('');
	const [evaluationAddress, setEvaluationAddress] = useState('');
	const [evaluationRegDate, setEvaluationRegDate] = useState('');
	const [evaluationSubDate, setEvaluationSubDate] = useState('');
	const [evaluationWilaya, setEvaluationWilaya] = useState('المدية');

	// Transmittal Letter (جدول إرسال) State
	const transmittalFrameRef = useRef<HTMLIFrameElement>(null);
	const [isTransmittalModalOpen, setIsTransmittalModalOpen] = useState(false);
	const [transmittalRefNumber, setTransmittalRefNumber] = useState('');
	const [transmittalDate, setTransmittalDate] = useState(() => new Date().toISOString().slice(0, 10));

	const transferReferenceText = `${transferDate || new Date().toISOString().slice(0, 10)} رقم : ${transferNumber || '02'} / م.و.أ.ط/ ${transferYear || new Date().getFullYear().toString()}`;

	function updateTransferReferenceText(value: string) {
		const match = value.match(/(\d{4}[/-]\d{1,2}[/-]\d{1,2})\s*رقم\s*:\s*(\d+)\s*\/\s*م\.و\.أ\.ط\/\s*(\d{4})/);
		if (!match) {
			setTransferNumber(value.trim() || '02');
			return;
		}
		const [, date, number, year] = match;
		setTransferDate(date.replace(/\//g, '-'));
		setTransferNumber(number);
		setTransferYear(year);
	}

	function medicalCertificateData(): MedicalCertData {
		return {
			lastName: medicalLastName,
			firstName: medicalFirstName,
			birthDate: medicalBirthDate,
			birthPlace: medicalBirthPlace,
			address: medicalAddress,
			phone: medicalPhone,
			email: medicalEmail,
		};
	}

	// Restore the PDF template used before v1.2.2 while retaining an in-app
	// Electron preview instead of opening a separate browser window.
	useEffect(() => {
		let isCurrent = true;
		let generatedUrl: string | null = null;

		setMedicalPdfUrl(null);
		if (!isMedicalModalOpen) {
			setIsMedicalPdfLoading(false);
			return () => {
				isCurrent = false;
			};
		}

		setIsMedicalPdfLoading(true);
		void generateMedicalCertificatePdf(medicalCertificateData())
			.then((pdfBytes) => {
				if (!isCurrent) return;
				generatedUrl = URL.createObjectURL(new Blob([pdfBytes as unknown as BlobPart], { type: 'application/pdf' }));
				setMedicalPdfUrl(generatedUrl);
				setIsMedicalPdfLoading(false);
			})
			.catch((error) => {
				console.error('Error generating medical certificate PDF:', error);
				if (isCurrent) setIsMedicalPdfLoading(false);
			});

		return () => {
			isCurrent = false;
			if (generatedUrl) URL.revokeObjectURL(generatedUrl);
		};
	}, [
		isMedicalModalOpen,
		medicalLastName,
		medicalFirstName,
		medicalBirthDate,
		medicalBirthPlace,
		medicalAddress,
		medicalPhone,
		medicalEmail,
	]);

	useEffect(() => {
		const routeClient = location.state ? toClient(location.state as Partial<Client>, id) : null;
		if (routeClient) {
			setClient(routeClient);
			setDraft(routeClient);
			if (routeClient.registrationDate) {
				const y = new Date(routeClient.registrationDate).getFullYear();
				if (y && y >= 2000) setArchiveYearInput(y);
			}
			return;
		}
		void clientService.find(id).then((storedClient) => {
			if (storedClient) {
				const full = toClient(storedClient, id);
				setClient(full);
				setDraft(full);
				if (full.registrationDate) {
					const y = new Date(full.registrationDate).getFullYear();
					if (y && y >= 2000) setArchiveYearInput(y);
				}
			}
		});
	}, [id, location.state]);

	useEffect(() => {
		if (paymentToast) {
			const timer = setTimeout(() => setPaymentToast(''), 3500);
			return () => clearTimeout(timer);
		}
	}, [paymentToast]);

	useEffect(() => {
		if (archiveToast) {
			const timer = setTimeout(() => setArchiveToast(''), 4000);
			return () => clearTimeout(timer);
		}
	}, [archiveToast]);

	

	async function handleRestoreClient() {
		if (!client) return;
		setIsArchivingOrRestoring(true);
		try {
			const updated = await clientService.restoreClient(String(client.id));
			const full = toClient(updated, String(client.id));
			setClient(full);
			setDraft(full);
			setArchiveToast('تم استرجاع ملف المتدرب بنجاح إلى قائمة العملاء الحاليين');
		} catch (err) {
			alert(err instanceof Error ? err.message : 'تعذر استرجاع الملف');
		} finally {
			setIsArchivingOrRestoring(false);
		}
	}

	async function handleDeleteClient() {
		if (!client) return;
		const confirmed = window.confirm(`هل أنت متأكد من رغبتك في حذف ملف المترشح "${client.name}" نهائياً؟\nلا يمكن التراجع عن هذا الإجراء.`);
		if (!confirmed) return;
		try {
			await clientService.delete(String(client.id));
			navigate('/clients', { replace: true });
		} catch (err) {
			alert(err instanceof Error ? err.message : 'تعذر حذف ملف المترشح.');
		}
	}

	function handleDuplicateClient() {
		if (!client) return;
		navigate('/clients/new', { state: { duplicateFrom: client } });
	}

	if (!client || !draft) {
		return (
			<main className="profile-page" dir="rtl" lang="ar">
				<Sidebar />
				<section className="profile-content">جارٍ تحميل ملف العميل…</section>
			</main>
		);
	}

	const isDirty = editableValues(client) !== editableValues(draft);

	const currentClient = isEditing ? draft : client;
	const totalDocs = currentClient.documents?.length || 0;
	const receivedCount = currentClient.receivedDocuments?.filter((id) =>
		currentClient.documents?.some((doc) => doc.id === id)
	).length || 0;

	const draftPaid = Number(draft.paidAmount ?? 0);
	const draftTotal = Number(draft.totalAmount ?? 35000);
	const remainingAmount = Math.max(0, draftTotal - draftPaid);

	const clientPaid = Number(client.paidAmount ?? 0);
	const clientTotal = Number(client.totalAmount ?? 35000);
	const clientRemaining = Math.max(0, clientTotal - clientPaid);
	const lastExam = getLatestExam(currentClient.attendance);

	function handleOpenPaymentModal() {
		const rem = client ? Math.max(0, Number(client.totalAmount ?? 35000) - Number(client.paidAmount ?? 0)) : 0;
		setPaymentAmountInput(rem > 0 ? String(rem) : '5000');
		setPaymentMethod('cash');
		setPaymentNote('');
		setIsPaymentModalOpen(true);
	}

	function handleClosePaymentModal() {
		setIsPaymentModalOpen(false);
	}

	async function handleSubmitPayment(e: React.FormEvent) {
		e.preventDefault();
		const amount = parseFloat(paymentAmountInput);
		if (isNaN(amount) || amount <= 0) {
			alert('يرجى إدخال مبلغ صحيح.');
			return;
		}
		if (!client) return;

		try {
			const saved = await clientService.recordPayment(String(client.id), amount, paymentNote);
			const full = toClient(saved, String(client.id));
			setClient(full);
			setDraft(full);
			setIsPaymentModalOpen(false);
			setPaymentToast(`تم تسجيل دفعة بنجاح بمبلغ ${formatCurrency(amount)}`);
		} catch (err) {
			alert('حدث خطأ أثناء حفظ الدفعة. حاول مرة أخرى.');
		}
	}

	function updateDraft<K extends keyof Client>(field: K, value: Client[K]) {
		setDraft((current) => (current ? { ...current, [field]: value } : current));
	}

	function toggleDocument(id: string) {
		if (!isEditing) return;
		setDraft((current) => {
			if (!current) return current;
			const received = current.receivedDocuments || [];
			const nextReceived = received.includes(id)
				? received.filter((docId) => docId !== id)
				: [...received, id];
			return { ...current, receivedDocuments: nextReceived };
		});
	}

	function toggleObtainedCategory(category: string) {
		if (!isEditing) return;
		setDraft((current) => {
			if (!current) return current;
			const list = current.obtainedCategories || [];
			const nextList = list.includes(category)
				? list.filter((cat) => cat !== category)
				: [...list, category];
			return { ...current, obtainedCategories: nextList };
		});
	}

	async function handleAttendanceUpdate(updatedAttendance: AttendanceCardType) {
		if (!client) return;
		const updated = {
			...client,
			attendance: updatedAttendance,
		};
		setDraft(updated);
		try {
			const saved = await clientService.update(String(client.id), updated);
			const full = toClient(saved, String(client.id));
			setClient(full);
			setDraft(full);
		} catch {
			setSaveError('تعذر حفظ تحديث بطاقة المداومة. حاول مرة أخرى.');
		}
	}

	async function handlePhotoUpload(photoDataUrl: string) {
		if (!client) return;

		if (isEditing) {
			setDraft((current) => {
				if (!current) return current;
				return {
					...current,
					photo: photoDataUrl,
				};
			});
			return;
		}

		try {
			setIsSaving(true);
			setSaveError('');
			const updated: Client = {
				...client,
				photo: photoDataUrl,
			};
			const saved = await clientService.update(String(client.id), updated);
			const full = toClient(saved, String(client.id));
			setClient(full);
			setDraft(full);
			setAdvanceNotice('تم تحديث صورة المترشح بنجاح');
			window.setTimeout(() => setAdvanceNotice(''), 4000);
		} catch (error) {
			setSaveError(error instanceof Error ? error.message : 'تعذر حفظ صورة المترشح.');
		} finally {
			setIsSaving(false);
		}
	}

	async function handlePhotoRemove() {
		if (!client) return;
		if (!window.confirm('هل أنت متأكد من حذف صورة المترشح؟')) return;

		if (isEditing) {
			setDraft((current) => {
				if (!current) return current;
				return {
					...current,
					photo: '',
				};
			});
			return;
		}

		try {
			setIsSaving(true);
			setSaveError('');
			const updated: Client = {
				...client,
				photo: '',
			};
			const saved = await clientService.update(String(client.id), updated);
			const full = toClient(saved, String(client.id));
			setClient(full);
			setDraft(full);
			setAdvanceNotice('تم حذف صورة المترشح');
			window.setTimeout(() => setAdvanceNotice(''), 4000);
		} catch (error) {
			setSaveError(error instanceof Error ? error.message : 'تعذر حذف صورة المترشح.');
		} finally {
			setIsSaving(false);
		}
	}

	async function handleSaveNote(e: React.FormEvent) {
		e.preventDefault();
		const text = noteText.trim();
		if (!text || !client) return;
		setIsSavingNote(true);
		try {
			const saved = await clientService.addNote(String(client.id), text);
			const full = toClient(saved, String(client.id));
			setClient(full);
			setDraft(full);
			setNoteText('');
			setIsNoteModalOpen(false);
		} catch {
			setSaveError('تعذر حفظ الملاحظة. حاول مرة أخرى.');
		} finally {
			setIsSavingNote(false);
		}
	}

	function handleOpenMedicalModal() {
		if (!currentClient) return;
		const { lastName, firstName } = splitClientName(currentClient.name || '');
		setMedicalLastName(lastName);
		setMedicalFirstName(firstName);
		setMedicalBirthDate(currentClient.birthDate ? currentClient.birthDate.replace(/-/g, '/') : '');
		setMedicalBirthPlace(currentClient.birthPlace || '');
		setMedicalAddress(currentClient.address || '');
		setMedicalPhone(currentClient.phone || '');
		setMedicalEmail(currentClient.email || '');
		setIsMedicalModalOpen(true);
	}

	function handleOpenConvocationModal() {
		if (!currentClient) return;
		const latestExam = getLatestExam(currentClient.attendance);
		if (latestExam?.date && !convocationExamDate) {
			setConvocationExamDate(latestExam.date);
		} else if (!convocationExamDate) {
			setConvocationExamDate(new Date().toISOString().slice(0, 10));
		}
		setIsConvocationModalOpen(true);
	}

	function handleOpenTransferModal() {
		if (!currentClient) return;
		const { lastName, firstName } = splitClientName(currentClient.name || '');
		const birthDateFormatted = currentClient.birthDate ? currentClient.birthDate.replace(/-/g, '/') : '';
		const birthPlace = (currentClient.birthPlace || '').trim();
		const birth = birthDateFormatted
			? birthPlace
				? `${birthDateFormatted} بـ ${birthPlace}`
				: birthDateFormatted
			: birthPlace;

		setTransferLastName(lastName);
		setTransferFirstName(firstName);
		setTransferBirth(birth || '');
		setTransferRegNum(currentClient.registrationNumber || '');
		setTransferNumber('02');
		setTransferYear(new Date().getFullYear().toString());
		setTransferFrom('بوطيبة محمد');
		setTransferTo('');
		setTransferReason('');
		setTransferDate(new Date().toISOString().slice(0, 10));
		setIsTransferModalOpen(true);
	}

	function handleOpenEvaluationModal() {
		if (!currentClient) return;
		setEvaluationName(currentClient.name || '');
		setEvaluationBirth(formatEvaluationBirth(currentClient.birthDate, currentClient.birthPlace));
		setEvaluationAddress(currentClient.address || '');
		setEvaluationRegDate(formatEvaluationDate(currentClient.registrationDate));
		setEvaluationSubDate(formatEvaluationDate(currentClient.attendance?.submissionDate || currentClient.registrationDate));
		setEvaluationWilaya('المدية');
		setIsEvaluationModalOpen(true);
	}

	function handleOpenTransmittalModal() {
		if (!currentClient) return;
		setTransmittalRefNumber('');
		setTransmittalDate(currentClient.attendance?.submissionDate || currentClient.registrationDate || new Date().toISOString().slice(0, 10));
		setIsTransmittalModalOpen(true);
	}

	function cancelEdit() {
		setDraft(client);
		setSaveError('');
		setIsEditing(false);
	}

	async function saveChanges() {
		if (!client || !draft || !isDirty) return;
		setIsSaving(true);
		setSaveError('');
		setAdvanceNotice('');
		try {
			// Advance stage only when an exam newly changes to ناجح in this edit.
			const newlyPassedExam = hasNewlyPassedExam(client.attendance, draft.attendance);
			const currentStage = draft.stage || 'قانون المرور';
			const nextStage = getNextStage(currentStage);
			const shouldAdvance = newlyPassedExam && nextStage !== currentStage && draft.stage === client.stage;

			const finalDraft = shouldAdvance ? { ...draft, stage: nextStage } : draft;

			const savedClient = await clientService.update(String(client.id), finalDraft);
			const full = toClient(savedClient, String(client.id));
			setClient(full);
			setDraft(full);
			setIsEditing(false);

			if (shouldAdvance) {
				setAdvanceNotice(`تم ترقية المترشح تلقائياً إلى مرحلة: ${nextStage}`);
				window.setTimeout(() => setAdvanceNotice(''), 5000);
			}
		} catch (error) {
			setSaveError(error instanceof Error ? error.message : 'تعذر حفظ التغييرات. حاول مرة أخرى.');
		} finally {
			setIsSaving(false);
		}
	}

	const stageBadgeStyle =
		currentClient.stage === 'منتهي'
			? { background: 'var(--bg-card-alt)', color: 'var(--text-secondary)' }
			: currentClient.stage === 'سياقة عامة'
			? { background: 'var(--success-tint)', color: 'var(--success)' }
			: currentClient.stage === 'مناورات'
			? { background: 'var(--warning-tint)', color: 'var(--warning-text)' }
			: { background: 'var(--primary-tint)', color: 'var(--primary)' };

	return (
		<main className="profile-page" dir="rtl" lang="ar">
			<Sidebar />
			<section className="profile-content">
<ProfileHeader
					client={currentClient}
					isEditing={isEditing}
					isSaving={isSaving}
					isDirty={isDirty}
					isArchivingOrRestoring={isArchivingOrRestoring}
					activeMainTab={activeMainTab}
					advanceNotice={advanceNotice}
					saveError={saveError}
					onOpenPaymentModal={handleOpenPaymentModal}
					onStartEditing={() => setIsEditing(true)}
					onSaveChanges={saveChanges}
					onCancelEdit={cancelEdit}
					onOpenMedicalCertModal={handleOpenMedicalModal}
					onOpenConvocationModal={handleOpenConvocationModal}
					onOpenTransferModal={handleOpenTransferModal}
					onOpenEvaluationCardModal={handleOpenEvaluationModal}
					onOpenTransmittalModal={handleOpenTransmittalModal}
					onArchiveClick={() => setIsArchiveModalOpen(true)}
					onRestoreClient={handleRestoreClient}
					onTabChange={setActiveMainTab}
					onPhotoUpload={handlePhotoUpload}
					onPhotoRemove={handlePhotoRemove}
					onDuplicateClient={handleDuplicateClient}
					onDeleteClient={handleDeleteClient}
				/>

								<ProfileMainContent
					client={client}
					draft={draft}
					isEditing={isEditing}
					activeMainTab={activeMainTab}
					historyFilter={historyFilter}
					onHistoryFilterChange={setHistoryFilter}
					onUpdateDraft={updateDraft}
					onToggleDocument={toggleDocument}
					onToggleObtainedCategory={toggleObtainedCategory}
					onAttendanceUpdate={handleAttendanceUpdate}
					onOpenNoteModal={() => setIsNoteModalOpen(true)}
					onSetNoteModalOpen={setIsNoteModalOpen}
				/>

			</section>

			{/* Record Payment Modal */}
			{isPaymentModalOpen && (
				<div className="modal-overlay" onClick={handleClosePaymentModal}>
					<div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
						<div className="modal-header">
							<h3 className="modal-title">تسجيل دفعة مالية للمترشح</h3>
							<button type="button" className="btn-modal-close" onClick={handleClosePaymentModal}>
								<Icon name="close" size={18} />
							</button>
						</div>

						<form onSubmit={handleSubmitPayment} style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
							{/* Client Summary Box */}
							<div className="modal-client-preview">
								<div className="modal-client-details">
									<div><strong>المترشح:</strong> {client.name}</div>
									<div style={{ color: '#9a9cab' }}>
										الإجمالي: {formatCurrency(clientTotal)} · المسدد: {formatCurrency(clientPaid)}
									</div>
								</div>
								<div style={{ textAlign: 'left' }}>
									<div style={{ fontSize: '11px', color: '#9a9cab' }}>المتبقي الحالي:</div>
									<div style={{ fontSize: '16px', fontWeight: 800, color: clientRemaining > 0 ? '#ffc78a' : '#86efac' }}>
										{formatCurrency(clientRemaining)}
									</div>
								</div>
							</div>

							{/* Amount Input */}
							<div className="modal-form-group">
								<label className="modal-form-label">المبلغ المدفوع (د.ج)</label>
								<input
									type="number"
									min="1"
									required
									value={paymentAmountInput}
									onChange={(e) => setPaymentAmountInput(e.target.value)}
									placeholder="المبلغ"
									className="modal-input"
									style={{ fontSize: '16px', fontWeight: 700 }}
								/>
							</div>

							

							{/* Notes */}
							<div className="modal-form-group">
								<label className="modal-form-label">ملاحظات (اختياري)</label>
								<input
									type="text"
									value={paymentNote}
									onChange={(e) => setPaymentNote(e.target.value)}
									placeholder="ملاحظات الدفع"
									className="modal-input"
								/>
							</div>

							<div className="modal-footer">
								<button
									type="button"
									className="btn-secondary"
									onClick={handleClosePaymentModal}
								>
									إلغاء
								</button>
								<button
									type="submit"
									className="btn-primary-submit"
								>
									تأكيد وحفظ الدفعة
								</button>
							</div>
						</form>
					</div>
				</div>
			)}

			{isNoteModalOpen && (
				<div className="modal-overlay" onClick={() => setIsNoteModalOpen(false)}>
					<div className="modal-dialog history-note-modal" onClick={(e) => e.stopPropagation()}>
						<div className="modal-header">
							<h3 className="modal-title">إضافة ملاحظة إدارية</h3>
							<button type="button" className="btn-modal-close" onClick={() => setIsNoteModalOpen(false)}><Icon name="close" size={18} /></button>
						</div>
						<form onSubmit={handleSaveNote}>
							<label className="modal-form-label" htmlFor="history-note">الملاحظة</label>
							<textarea
								id="history-note"
								className="modal-input history-note-input"
								value={noteText}
								onChange={(event) => setNoteText(event.target.value)}
								placeholder="ملاحظة"
								autoFocus
								required
							/>
							<div className="modal-footer">
								<button type="button" className="btn-secondary" onClick={() => setIsNoteModalOpen(false)}>إلغاء</button>
								<button type="submit" className="btn-primary-submit" disabled={isSavingNote}>{isSavingNote ? 'جارٍ الحفظ…' : 'حفظ الملاحظة'}</button>
							</div>
						</form>
					</div>
				</div>
			)}

			{/* Toast Notification */}
			{paymentToast && (
				<div className="payments-toast">
					<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
						<polyline points="20 6 9 17 4 12" />
					</svg>
					<span>{paymentToast}</span>
				</div>
			)}

			{/* Archive Modal */}
			{isArchiveModalOpen && client && (
				<div className="archive-modal-overlay" onClick={() => setIsArchiveModalOpen(false)}>
					<div className="archive-modal" onClick={(e) => e.stopPropagation()}>
						<div className="archive-modal-title">
							<Icon name="archive" size={20} />
							<span>أرشفة ملف المتدرب</span>
						</div>
						<p className="archive-modal-desc">
							هل تريد أرشفة ملف المتدرب <strong>{client.name}</strong>؟
							سيتم نقل الملف من قائمة العملاء الحاليين إلى الأرشيف السنوي، ويمكنك استرجاعه في أي وقت.
						</p>

						<div className="archive-year-select-group">
							<label htmlFor="client-archive-year">اختر سنة الأرشيف:</label>
							<select
								id="client-archive-year"
								className="archive-year-select"
								value={archiveYearInput}
								onChange={(e) => setArchiveYearInput(Number(e.target.value))}
							>
								{[2027, 2026, 2025, 2024, 2023, 2022].map((y) => (
									<option key={y} value={y}>
										أرشيف سنة {y}
									</option>
								))}
							</select>
						</div>

						<div className="archive-modal-actions">
							<button
								type="button"
								className="button"
								onClick={() => setIsArchiveModalOpen(false)}
								disabled={isArchivingOrRestoring}
							>
								إلغاء
							</button>
						</div>
					</div>
				</div>
			)}

			{/* Archive Toast */}
			{archiveToast && (
				<div className="toast-feedback">
					<Icon name="check" size={18} />
					<span>{archiveToast}</span>
				</div>
			)}

			{/* Convocation Modal */}
			{isConvocationModalOpen && currentClient && (
				<DocumentPreviewModal
					title={<><Icon name="document" size={20} /> إستــــــدعـــــــــاء</>}
					summary={<>المترشح: <strong>{currentClient.name}</strong>{' • '}الصنف: <strong>{currentClient.training || 'B'}</strong></>}
					controls={
						<>
							<label className="document-preview-field">
								<span>رقم الاستدعاء</span>
								<input
									type="text"
									value={convocationNumber}
									onChange={(event) => setConvocationNumber(event.target.value)}
									placeholder="رقم الاستدعاء"
								/>
							</label>
							<label className="document-preview-field">
								<span>تاريخ التحرير</span>
								<input
									type="date"
									value={convocationIssuedDate}
									onChange={(event) => setConvocationIssuedDate(event.target.value)}
								/>
							</label>
							<label className="document-preview-field">
								<span>تاريخ الامتحان</span>
								<input
									type="date"
									value={convocationExamDate}
									onChange={(event) => setConvocationExamDate(event.target.value)}
								/>
							</label>
							<label className="document-preview-field">
								<span>الساعة ({hourToArabic(convocationTime)})</span>
								<input
									type="time"
									value={convocationTime}
									onChange={(event) => setConvocationTime(event.target.value)}
								/>
							</label>
						</>
					}
					onClose={() => setIsConvocationModalOpen(false)}
					preview={
						<iframe
							ref={convocationFrameRef}
							srcDoc={getConvocationLetterHtml(currentClient, {
								referenceNumber: convocationNumber,
								issuedDate: convocationIssuedDate,
								examDate: convocationExamDate,
								examTime: convocationTime,
							})}
							style={{ width: '100%', height: '100%', border: 'none', display: 'block' }}
							title="معاينة إستدعاء الامتحان"
						/>
					}
					downloadLabel="تحميل الاستدعاء"
					downloadTitle="تنزيل الاستدعاء كملف HTML قابل للطباعة"
					onDownload={() => downloadConvocationLetter(currentClient, {
						referenceNumber: convocationNumber,
						issuedDate: convocationIssuedDate,
						examDate: convocationExamDate,
						examTime: convocationTime,
					})}
					printLabel="طباعة الاستدعاء"
					onPrint={() => convocationFrameRef.current?.contentWindow?.print()}
				/>
			)}

			{/* Transfer Request Modal */}
			{isTransferModalOpen && currentClient && (
				<DocumentPreviewModal
					title={<><Icon name="document" size={20} /> طـلـب تـحـويـل مـلـف رخصة السياقة</>}
					summary={<>المترشح: <strong>{currentClient.name}</strong>{' • '}الصنف: <strong>{currentClient.training || 'B'}</strong></>}
					controls={
						<>
							<label className="document-preview-field">
								<span>رقم الطلب</span>
								<input
									type="text"
									value={transferReferenceText}
									onChange={(event) => updateTransferReferenceText(event.target.value)}
									placeholder="رقم الطلب"
								/>
							</label>
							<label className="document-preview-field">
								<span>من (المدرسة الأصلية)</span>
								<input
									type="text"
									value={transferFrom}
									onChange={(event) => setTransferFrom(event.target.value || 'بوطيبة محمد')}
									placeholder="اسم المدرسة الأصلية"
								/>
							</label>
							<label className="document-preview-field">
								<span>إلى مدرسة تعليم السياقة</span>
								<input
									type="text"
									value={transferTo}
									onChange={(event) => setTransferTo(event.target.value)}
									placeholder="اسم المدرسة المستهدفة"
								/>
							</label>
							<label className="document-preview-field">
								<span>أسباب التحويل</span>
								<input
									type="text"
									value={transferReason}
									onChange={(event) => setTransferReason(event.target.value)}
									placeholder="أدخل سبب التحويل"
								/>
							</label>
							<label className="document-preview-field">
								<span>تاريخ التحرير</span>
								<input
									type="date"
									value={transferDate}
									onChange={(event) => setTransferDate(event.target.value)}
								/>
							</label>
						</>
					}
					onClose={() => setIsTransferModalOpen(false)}
					preview={
						<iframe
							ref={transferFrameRef}
							srcDoc={getTransferRequestHtml(currentClient, {
								referenceNumber: transferNumber,
								year: transferYear,
								transferFrom,
								transferTo,
								lastName: transferLastName,
								firstName: transferFirstName,
								birth: transferBirth,
								registrationNumber: transferRegNum,
								reason: transferReason,
								issuedDate: transferDate,
							})}
							style={{ width: '100%', height: '100%', border: 'none', display: 'block' }}
							title="معاينة طلب تحويل ملف رخصة السياقة"
						/>
					}
					downloadLabel="تحميل طلب التحويل"
					downloadTitle="تنزيل طلب التحويل كملف HTML قابل للطباعة"
					onDownload={() => downloadTransferRequest(currentClient, {
						referenceNumber: transferNumber,
						year: transferYear,
						transferFrom,
						transferTo,
						lastName: transferLastName,
						firstName: transferFirstName,
						birth: transferBirth,
						registrationNumber: transferRegNum,
						reason: transferReason,
						issuedDate: transferDate,
					})}
					printLabel="طباعة طلب التحويل"
					onPrint={() => transferFrameRef.current?.contentWindow?.print()}
				/>
			)}

			{/* Evaluation Card (بطاقة تقييم) Modal */}
			{isEvaluationModalOpen && currentClient && (
				<DocumentPreviewModal
					title={<><Icon name="document" size={20} /> بطاقة تقييم المترشحين لسياقة السيارات ذات المحرك</>}
					summary={<>المترشح: <strong>{evaluationName || currentClient.name}</strong>{' • '}الصنف: <strong>{currentClient.training || 'B'}</strong></>}
					controls={
						<>
							<label className="document-preview-field">
								<span>الإسم واللقب</span>
								<input
									type="text"
									value={evaluationName}
									onChange={(event) => setEvaluationName(event.target.value)}
									placeholder="الاسم الكامل"
								/>
							</label>
							<label className="document-preview-field">
								<span>تاريخ ومكان الميلاد</span>
								<input
									type="text"
									value={evaluationBirth}
									onChange={(event) => setEvaluationBirth(event.target.value)}
									placeholder="تاريخ ومكان الميلاد"
								/>
							</label>
							<label className="document-preview-field">
								<span>العنوان</span>
								<input
									type="text"
									value={evaluationAddress}
									onChange={(event) => setEvaluationAddress(event.target.value)}
									placeholder="العنوان الكامل"
								/>
							</label>
							<label className="document-preview-field">
								<span>تاريخ التسجيل</span>
								<input
									type="text"
									value={evaluationRegDate}
									onChange={(event) => setEvaluationRegDate(event.target.value)}
									placeholder="تاريخ التسجيل"
								/>
							</label>
							<label className="document-preview-field">
								<span>تاريخ إيداع الملف</span>
								<input
									type="text"
									value={evaluationSubDate}
									onChange={(event) => setEvaluationSubDate(event.target.value)}
									placeholder="تاريخ إيداع الملف"
								/>
							</label>
							<label className="document-preview-field">
								<span>الولاية</span>
								<input
									type="text"
									value={evaluationWilaya}
									onChange={(event) => setEvaluationWilaya(event.target.value)}
									placeholder="الولاية"
								/>
							</label>
						</>
					}
					onClose={() => setIsEvaluationModalOpen(false)}
					preview={
						<iframe
							ref={evaluationFrameRef}
							srcDoc={getEvaluationCardHtml(currentClient, {
								name: evaluationName,
								birth: evaluationBirth,
								address: evaluationAddress,
								registrationDate: evaluationRegDate,
								submissionDate: evaluationSubDate,
								wilaya: evaluationWilaya,
							})}
							style={{ width: '100%', height: '100%', border: 'none', display: 'block' }}
							title="معاينة بطاقة تقييم المترشح"
						/>
					}
					downloadLabel="تحميل بطاقة التقييم"
					downloadTitle="تنزيل بطاقة التقييم كملف HTML قابل للطباعة"
					onDownload={() => downloadEvaluationCard(currentClient, {
						name: evaluationName,
						birth: evaluationBirth,
						address: evaluationAddress,
						registrationDate: evaluationRegDate,
						submissionDate: evaluationSubDate,
						wilaya: evaluationWilaya,
					})}
					printLabel="طباعة بطاقة التقييم"
					onPrint={() => evaluationFrameRef.current?.contentWindow?.print()}
				/>
			)}

			{/* Medical Certificate (شهادة طبية) Modal */}
			{isMedicalModalOpen && currentClient && (
				<DocumentPreviewModal
					title={<><Icon name="print" size={20} /> شهادة طبية لطلب رخصة سياقة</>}
					summary={<>المترشح: <strong>{medicalLastName} {medicalFirstName}</strong></>}
					controls={
						<>
							<label className="document-preview-field">
								<span>اللقب</span>
								<input
									type="text"
									value={medicalLastName}
									onChange={(event) => setMedicalLastName(event.target.value)}
									placeholder="اللقب"
								/>
							</label>
							<label className="document-preview-field">
								<span>الإسم</span>
								<input
									type="text"
									value={medicalFirstName}
									onChange={(event) => setMedicalFirstName(event.target.value)}
									placeholder="الإسم"
								/>
							</label>
							<label className="document-preview-field">
								<span>تاريخ الميلاد</span>
								<input
									type="text"
									value={medicalBirthDate}
									onChange={(event) => setMedicalBirthDate(event.target.value)}
									placeholder="YYYY/MM/DD"
								/>
							</label>
							<label className="document-preview-field">
								<span>مكان الميلاد</span>
								<input
									type="text"
									value={medicalBirthPlace}
									onChange={(event) => setMedicalBirthPlace(event.target.value)}
									placeholder="مكان الميلاد"
								/>
							</label>
							<label className="document-preview-field">
								<span>العنوان</span>
								<input
									type="text"
									value={medicalAddress}
									onChange={(event) => setMedicalAddress(event.target.value)}
									placeholder="العنوان الكامل"
								/>
							</label>
							<label className="document-preview-field">
								<span>رقم الهاتف</span>
								<input
									type="text"
									value={medicalPhone}
									onChange={(event) => setMedicalPhone(event.target.value)}
									placeholder="رقم الهاتف"
								/>
							</label>
							<label className="document-preview-field">
								<span>البريد الإلكتروني</span>
								<input
									type="text"
									value={medicalEmail}
									onChange={(event) => setMedicalEmail(event.target.value)}
									placeholder="البريد الإلكتروني"
								/>
							</label>
						</>
					}
					onClose={() => setIsMedicalModalOpen(false)}
					preview={isMedicalPdfLoading ? (
						<div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 1, color: '#fff', fontSize: '15px', fontWeight: 700 }}>
							جاري تجهيز الشهادة الطبية...
						</div>
					) : medicalPdfUrl ? (
						<iframe ref={medicalFrameRef} src={medicalPdfUrl} style={{ width: '100%', height: '100%', border: 'none', display: 'block' }} title="معاينة الشهادة الطبية" />
					) : (
						<div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 1, color: '#ffb4ab', fontSize: '14px' }}>
							حدث خطأ أثناء تحميل معاينة الشهادة الطبية.
						</div>
					)}
					downloadLabel="تحميل الشهادة الطبية (PDF)"
					downloadTitle="تنزيل الشهادة الطبية الأصلية كملف PDF"
					onDownload={() => downloadMedicalCertificatePdf(medicalCertificateData())}
					printLabel="طباعة الشهادة الطبية"
					onPrint={() => medicalFrameRef.current?.contentWindow?.print()}
				/>
			)}

			{/* Transmittal Letter (جدول إرسال) Modal */}
			{isTransmittalModalOpen && currentClient && (
				<DocumentPreviewModal
					title={<><Icon name="send" size={20} /> جــــــــــــــــدول إرســــــــــــال</>}
					summary={<>المترشح: <strong>{currentClient.name}</strong>{' • '}الصنف: <strong>{currentClient.training || 'B'}</strong></>}
					controls={
						<>
							<label className="document-preview-field">
								<span>الرقــــــــــــــــم</span>
								<input
									type="text"
									value={transmittalRefNumber}
									onChange={(event) => setTransmittalRefNumber(event.target.value)}
									placeholder="رقم الإرسال"
								/>
							</label>
							<label className="document-preview-field">
								<span>التاريخ</span>
								<input
									type="date"
									value={transmittalDate}
									onChange={(event) => setTransmittalDate(event.target.value)}
								/>
							</label>
						</>
					}
					onClose={() => setIsTransmittalModalOpen(false)}
					preview={
						<iframe
							ref={transmittalFrameRef}
							srcDoc={getClientTransmittalLetterHtml(currentClient, {
								referenceNumber: transmittalRefNumber,
								date: transmittalDate,
							})}
							style={{ width: '100%', height: '100%', border: 'none', display: 'block' }}
							title="معاينة جدول الإرسال"
						/>
					}
					downloadLabel="تحميل جدول الإرسال"
					downloadTitle="تنزيل جدول الإرسال كملف HTML قابل للطباعة"
					onDownload={() => downloadClientTransmittalLetter(currentClient, {
						referenceNumber: transmittalRefNumber,
						date: transmittalDate,
					})}
					printLabel="طباعة جدول الإرسال"
					onPrint={() => transmittalFrameRef.current?.contentWindow?.print()}
				/>
			)}
		</main>
	);
}
