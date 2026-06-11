import { Component } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs'; // 👈 Import Observable for uploadNewFile
import * as XLSX from 'xlsx'; // Import the xlsx library
import Swal from 'sweetalert2';
import { ResumeService } from '../resume.service';

@Component({
  selector: 'app-resume-ssearch',
  templateUrl: './resume-ssearch.component.html',
  styleUrls: ['./resume-ssearch.component.scss']
})
export class ResumeSsearchComponent {
  searchText: string = "";
  searchQuery: string = '';
  results: any[] = [];
  searchDone: boolean = false;
  editMode: boolean = false;
  editableResume: any = null;
  
  // Properties for file replacement
  newFile: File | null = null;
  newFileSelected: boolean = false;
  parsedExcelData: any[] = [];

  constructor(
  private http: HttpClient,
  private resumeService: ResumeService
) {}

  // ----------------------------------------------------
  // 🔍 Core Operations (Search, Edit, Delete)
  // ----------------------------------------------------

  search() {
    if (!this.searchQuery.trim()) return;

    this.http.get<any[]>(`http://localhost:3000/api/resumes/search?q=${this.searchQuery}`) 
      .subscribe({
        next: data => {
          this.results = data;
          this.searchDone = true;
            
        },
        error: err => {
          console.error("Search error:", err);
        }
      });
  }
  
  editResume(resume: any) {
    this.editMode = true;
    // Deep clone the object for editing
    this.editableResume = { ...resume }; 
  }
  
  cancelEdit() {
    this.editMode = false;
    this.editableResume = null;
    this.newFile = null;
    this.newFileSelected = false;
  }

  // ----------------------------------------------------
  // 📁 File Handling Methods
  // ----------------------------------------------------

  onFileChange(event: any) {
    const fileList: FileList = event.target.files;
    if (fileList.length > 0) {
        this.newFile = fileList[0];
        this.newFileSelected = true;
    } else {
        this.newFile = null;
        this.newFileSelected = false;
    }
  }

  uploadNewFile(id: number, file: File): Observable<any> {
    const formData = new FormData();
    formData.append('resumeFile', file, file.name);

    // Endpoint for file replacement (PATCH)
    return this.http.patch(`http://localhost:3000/api/resumes/file/${id}`, formData);
  }

  resetEditState(message: string, isSuccess: boolean = true) {
    // Show Alert
    Swal.fire({
      title: isSuccess ? '✅ Success!' : '⚠️ Warning',
      text: message,
      icon: isSuccess ? 'success' : 'warning',
      confirmButtonColor: '#3085d6',
      confirmButtonText: 'OK'
    }).then(() => {
      // Clean up state
      this.editMode = false;
      this.editableResume = null;
      this.newFile = null;
      this.newFileSelected = false;
      // Refresh results to show potential file path update
      this.search(); 
    });
  }

  // ----------------------------------------------------
  // 💾 SAVE EDIT METHOD (Two-Step Process)
  // ----------------------------------------------------
  saveEdit() {
    if (!this.editableResume) return;
    this.editableResume.experience = Number(this.editableResume.experience) || 0;
    this.editableResume.currentSalary = Number(String(this.editableResume.currentSalary).replace(/,/g, '')) || 0;
    this.editableResume.expectedSalary = Number(String(this.editableResume.expectedSalary).replace(/,/g, '')) || 0;
    let metadataMessage: string = 'Resume updated successfully!';

    // 1. UPDATE METADATA (PUT Request)
    this.http.put(`http://localhost:3000/api/resumes/${this.editableResume.id}`, this.editableResume)
        .subscribe({
            next: (response: any) => {
                // If the backend returns the updated object, use it for local array update
                const updatedResume = response || this.editableResume; 
                
                // 2. CHECK AND UPDATE FILE (PATCH Request)
                if (this.newFileSelected && this.newFile) {
                    this.uploadNewFile(this.editableResume.id, this.newFile)
                        .subscribe({
                            next: (fileResponse: any) => {
                                // Update local result with new file path
                                updatedResume.resumeFilePath = fileResponse.resumeFilePath;
                                
                                this.updateLocalResults(updatedResume);
                                this.resetEditState(metadataMessage + '. File also updated successfully!');
                            },
                            error: (fileErr) => {
                                console.error('File update failed:', fileErr);
                                this.updateLocalResults(updatedResume); // Update metadata locally
                                this.resetEditState(metadataMessage + '. WARNING: File update failed, please check server logs.', false);
                            }
                        });
                } else {
                    // Only metadata updated
                    this.updateLocalResults(updatedResume);
                    this.resetEditState(metadataMessage);
                }
            },
            error: (err) => {
                console.error('Metadata update failed:', err);
                Swal.fire('❌ Error!', 'Failed to update resume. Please try again.', 'error');
            }
        });
  }
  
  updateLocalResults(updatedResume: any) {
    const index = this.results.findIndex(r => r.id === updatedResume.id);
    if (index !== -1) {
        this.results[index] = updatedResume;
    }
  }
 // ⬆️ EXCEL UPLOAD METHODS

  onExcelFileSelected(event: any) {
    this.parsedExcelData = []; // Clear previous data
    const file: File = event.target.files[0];

    if (file) {
      const reader = new FileReader();
      reader.onload = (e: any) => {
        const data = new Uint8Array(e.target.result);
        const workbook = XLSX.read(data, { type: 'array' });
        const sheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[sheetName];

        // Convert sheet data to JSON array
        const rawJson: any[] = XLSX.utils.sheet_to_json(worksheet, { header: 1 });

        if (rawJson.length > 1) {
            const headers = rawJson[0] as string[];
            const dataRows = rawJson.slice(1);
            
            // Map Excel headers (case-insensitive) to your database fields (keys)
            const map = {
                'name': headers.findIndex(h => h.toLowerCase() === 'name'),
                'email': headers.findIndex(h => h.toLowerCase() === 'email'),
                'jobTitle': headers.findIndex(h => h.toLowerCase() === 'job title'),
                'experience': headers.findIndex(h => h.toLowerCase() === 'experience'),
                'skills': headers.findIndex(h => h.toLowerCase() === 'skills'),
                'phone': headers.findIndex(h => h.toLowerCase() === 'phone'),
                'currentSalary': headers.findIndex(h => h.toLowerCase() === 'current salary'),
                'expectedSalary': headers.findIndex(h => h.toLowerCase() === 'expected salary'),
                'appliedPosition': headers.findIndex(h => h.toLowerCase() === 'applied position'),
                'nationality': headers.findIndex(h => h.toLowerCase() === 'nationality'),
            };

            // Transform dataRows into objects matching your expected JSON structure
            this.parsedExcelData = dataRows
              .map(row => ({
                  name: row[map.name],
                  email: row[map.email],
                  jobTitle: row[map.jobTitle],
                  experience: row[map.experience] || 0, // Default to 0 if null
                  skills: row[map.skills],
                  phone: row[map.phone],
                  currentSalary: row[map.currentSalary] || 0,
                  expectedSalary: row[map.expectedSalary] || 0,
                  appliedPosition: row[map.appliedPosition],
                  nationality: row[map.nationality],
                  // resumeFilePath is not included in bulk upload
              }))
              .filter(data => data.name && data.email); // Only accept records with Name and Email

        } else {
            Swal.fire({ icon: 'error', title: 'Error', text: 'Excel file is empty or missing headers.' });
        }
      };
      reader.readAsArrayBuffer(file);
    }
  }

  submitExcelData() {
    if (this.parsedExcelData.length === 0) {
      Swal.fire({ icon: 'warning', title: 'Empty Data', text: 'No valid data to submit.' });
      return;
    }

    const apiEndpoint = 'http://localhost:3000/api/resumes/bulk'; 

    this.http.post(apiEndpoint, { resumes: this.parsedExcelData }).subscribe({
      next: (res: any) => {
        Swal.fire({
          icon: 'success',
          title: 'Bulk Submission Success!',
          text: `${this.parsedExcelData.length} resumes submitted successfully.`,
          timer: 3000,
        }).then(() => {
          this.search(); // Refresh search results to show new data
        });
        this.parsedExcelData = []; // Clear data after submission
      },
      error: (err) => {
        console.error('Bulk Submit error:', err);
        Swal.fire({
          icon: 'error',
          title: 'Bulk Submission Failed!',
          text: err.error?.message || 'Error submitting excel data.',
        });
      },
    });
  }

  // ----------------------------------------------------
  // ⬇️ EXCEL EXPORT METHOD
  // ----------------------------------------------------
  
  exportResultsToExcel() {
    if (this.results.length === 0) {
      Swal.fire('No Data', 'There are no results to export.', 'warning');
      return;
    }
    
    // We export the results currently displayed on the page
    const dataToExport = this.results.map(r => ({
      'Name': r.name,
      'Email': r.email,
      'Job Title': r.jobTitle,
      'Experience (yrs)': r.experience,
      'Skills': r.skills,
      'Phone': r.phone,
      'Current Salary': r.currentSalary,
      'Expected Salary': r.expectedSalary,
      'Applied Position': r.appliedPosition,
      'Nationality': r.nationality,
      // Do not include 'id' or 'resumeFilePath' in the user's Excel sheet
    }));

    const worksheet: XLSX.WorkSheet = XLSX.utils.json_to_sheet(dataToExport);
    const workbook: XLSX.WorkBook = { Sheets: { 'data': worksheet }, SheetNames: ['data'] };
    const excelBuffer: any = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
    
    this.saveAsExcelFile(excelBuffer, 'Candidate_Search_Results');
  }

  // Helper method to trigger the file download
  private saveAsExcelFile(buffer: any, fileName: string): void {
    const data: Blob = new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;charset=UTF-8'
    });
    const downloadLink = document.createElement('a');
    
    // Create a URL for the blob
    const url = window.URL.createObjectURL(data);
    downloadLink.href = url;
    downloadLink.download = `${fileName}_${new Date().toLocaleDateString()}.xlsx`;
    
    // Append to body, click, and remove
    document.body.appendChild(downloadLink);
    downloadLink.click();
    document.body.removeChild(downloadLink);
    window.URL.revokeObjectURL(url); // Clean up the object URL

    Swal.fire({
      title: 'Download Complete!',
      text: 'Exported results to Excel successfully.',
      icon: 'success',
      toast: true,
      position: 'top-end',
      showConfirmButton: false,
      timer: 2000
    });
  }

  // ----------------------------------------------------
  // 🗑️ Delete and Download
  // ----------------------------------------------------

  deleteResume(id: number) {
    Swal.fire({
      title: 'Are you sure?',
      text: 'This resume will be permanently deleted!',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#d33',
      cancelButtonColor: '#3085d6',
      confirmButtonText: 'Yes, delete it!',
      cancelButtonText: 'Cancel'
    }).then((result) => {
      if (result.isConfirmed) {
        this.http.delete(`http://localhost:3000/api/resumes/${id}`).subscribe({
          next: () => {
            Swal.fire('Deleted!', 'Resume has been deleted.', 'success');
            this.results = this.results.filter(r => r.id !== id);
          },
          error: (err) => {
            console.error("Delete error:", err);
            Swal.fire('Error!', 'Failed to delete resume.', 'error');
          }
        });
      }
    });
  }

  downloadResume(resume: any) {
    const fileIdentifier = resume.resumeFilePath; 
    
    if (!fileIdentifier) {
      Swal.fire('Error', 'Resume file identifier not found for this entry.', 'error');
      return;
    }

    const downloadUrl = `http://localhost:3000/api/resumes/download/${fileIdentifier}`;

    const link = document.createElement('a');
    link.href = downloadUrl;
    link.download = fileIdentifier; 
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    
    Swal.fire({
      title: 'Downloading...',
      text: `Starting download for ${fileIdentifier}`,
      icon: 'info',
      toast: true,
      position: 'top-end',
      showConfirmButton: false,
      timer: 2000
    });
  }
  // 📤 Upload Excel
// -----------------------
onExcelUpload(event: any) {
  const file = event.target.files[0];
  if (!file) return;

  const formData = new FormData();
  formData.append('excelFile', file, file.name);

  this.http.post('http://localhost:3000/api/resumes/upload-excel', formData)
    .subscribe({
      next: () => {
        Swal.fire('Success', 'Excel data inserted successfully!', 'success');
        this.search();
      },
      error: () => Swal.fire('Error', 'Failed to upload Excel file', 'error')
    });
}


// -----------------------
// 📥 Download Excel
// -----------------------
downloadExcel() {
  this.http.get('http://localhost:3000/api/resumes/export-excel', {
    responseType: 'blob'
  }).subscribe({
    next: (data) => {
      const blob = new Blob([data], { type: 
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' 
      });
      const url = window.URL.createObjectURL(blob);

      const a = document.createElement('a');
      a.href = url;
      a.download = "resume_data.xlsx";
      a.click();
      window.URL.revokeObjectURL(url);

      Swal.fire('Success', 'Excel downloaded', 'success');
    },
    error: () => Swal.fire('Error', 'Failed to download excel', 'error')
  });
}
downloadFilteredExcel() {
  this.resumeService.exportFilteredExcel(this.searchText).subscribe((file: Blob) => {
    const url = window.URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = "filtered_resume.xlsx";
    a.click();
  });
}
}