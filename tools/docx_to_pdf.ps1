# Opens the report in Microsoft Word (hidden), refreshes the table of contents and all fields,
# saves the .docx and exports a PDF next to it.
#   powershell -ExecutionPolicy Bypass -File tools\docx_to_pdf.ps1 report\AQI_Case_Study_Report.docx
param([Parameter(Mandatory = $true)][string]$Docx)
$Docx = (Resolve-Path $Docx).Path
$Pdf = [IO.Path]::ChangeExtension($Docx, ".pdf")
$word = New-Object -ComObject Word.Application
$word.Visible = $false
$word.DisplayAlerts = 0
try {
    $doc = $word.Documents.Open($Docx, $false, $false)
    foreach ($toc in $doc.TablesOfContents) { $toc.Update() }
    [void]$doc.Fields.Update()
    foreach ($toc in $doc.TablesOfContents) { $toc.UpdatePageNumbers() }
    $doc.Save()
    $doc.ExportAsFixedFormat($Pdf, 17)   # 17 = wdExportFormatPDF
    $pages = $doc.ComputeStatistics(2)   # 2 = wdStatisticPages
    $doc.Close([ref]0)
    Write-Output "[pdf] $Pdf ($pages pages)"
} finally {
    $word.Quit()
    [void][Runtime.InteropServices.Marshal]::ReleaseComObject($word)
}
