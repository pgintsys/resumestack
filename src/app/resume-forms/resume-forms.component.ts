import { Component } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import Swal from 'sweetalert2';

@Component({
  selector: 'app-resume-form',
  templateUrl: './resume-forms.component.html',
  styleUrls: ['./resume-forms.component.scss']
})
export class ResumeFormsComponent {
  resumeForm: FormGroup;
  successMessage = '';
  errorMessage = '';
  // 1. New property to hold the selected file
  selectedFile: File | null = null; 

  constructor(private fb: FormBuilder, private http: HttpClient) {
    this.resumeForm = this.fb.group({
      name: ['', Validators.required],
      email: ['', [Validators.required, Validators.email]],
      jobTitle: ['', Validators.required],
      experience: [0, [Validators.required, Validators.min(0)]],
      skills: ['', Validators.required],
      phone: ['', [Validators.required, Validators.pattern('^[0-9]{10}$')]],
      currentSalary: [0, Validators.required],
      expectedSalary: [0, Validators.required],
      appliedPosition: ['', Validators.required],
      nationality: ['', Validators.required],
      // No Form control for the file input itself
    });
  }

  // 2. Method to capture the selected file from the file input
  onFileSelected(event: any) {
    const file: File = event.target.files[0];
    if (file) {
      this.selectedFile = file;
    } else {
      this.selectedFile = null;
    }
  }

  submitResume() {
    console.log("Submitting:", this.resumeForm.value);

    // Check both form validity and if a file has been selected
    if (this.resumeForm.invalid || !this.selectedFile) {
      Swal.fire({
        icon: 'error',
        title: 'Oops...',
        text: 'Please fill all required fields correctly and upload your resume file!',
      });
      return;
    }

    // 3. Create FormData object to send both text data and the file
    const formData = new FormData();

    // Append all form values
    Object.keys(this.resumeForm.controls).forEach(key => {
      formData.append(key, this.resumeForm.get(key)?.value);
    });

    // Append the file
    if (this.selectedFile) {
      // The name 'resumeFile' here must match what your backend (Node.js/Express)
      // is expecting when processing the file upload (e.g., using Multer).
      formData.append('resumeFile', this.selectedFile, this.selectedFile.name); 
    }

    // Send the FormData object
    this.http.post('http://localhost:3000/api/resumes', formData).subscribe({
      next: res => {
        Swal.fire({
          icon: 'success',
          title: 'Success!',
          text: 'Resume submitted successfully!',
          showConfirmButton: false,
          timer: 2000
        });

        this.resumeForm.reset();
        this.selectedFile = null; // Clear the selected file
        // Optional: Reset the file input element in the HTML if needed
      },
      error: err => {
        console.error("Submit error:", err);

        Swal.fire({
          icon: 'error',
          title: 'Submission Failed!',
          text: err.error?.message || 'Error submitting resume.',
        });
      }
    });
  }
}