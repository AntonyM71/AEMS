import axios from "axios"

const FALLBACK_NAME = "download.pdf"

export const filenameFromContentDisposition = (header?: string): string => {
	const encoded = /filename\*=UTF-8''([^;]+)/i.exec(header ?? "")?.[1]
	if (encoded) {
		return decodeURIComponent(encoded)
	}

	return /filename="?([^";]+)"?/i.exec(header ?? "")?.[1] ?? FALLBACK_NAME
}

export const downloadPdf = async (url: string) => {
	const response = await axios.get(url, { responseType: "blob" })
	const link = document.createElement("a")
	link.href = URL.createObjectURL(
		new Blob([response.data], { type: "application/pdf" })
	)
	link.download = filenameFromContentDisposition(
		response.headers["content-disposition"]
	)
	link.click()
	URL.revokeObjectURL(link.href)
}
