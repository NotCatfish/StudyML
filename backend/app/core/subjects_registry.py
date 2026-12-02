"""
StudyML Canonical Engineering Subject Registry (Single Source of Truth)
Location: backend/app/core/subjects_registry.py

Defines every supported engineering subject slug (<= 16 chars to satisfy PostgreSQL VARCHAR(16)),
human-readable title, academic Year/Semester, and canonical directory path under DJSCE_AIML_Syllabus/.
"""

from typing import Dict, List, Optional, Tuple

# Tuple schema: (slug, display_name, year, semester, syllabus_folder_relative_path)
CANONICAL_SUBJECTS: List[Tuple[str, str, int, int, Optional[str]]] = [
    # --- Year 1 ---
    ("em1", "Engineering Mathematics I", 1, 1, "Mathematics/Engineering_Mathematics_1"),
    ("ep", "Engineering Physics", 1, 1, "Applied_Sciences/Engineering_Physics"),
    ("bee", "Basic Electrical Engineering", 1, 1, "Electrical_and_Electronics/Basic_Electrical_Engineering"),
    ("cp", "Structured Programming in C", 1, 1, "Computer_Science/Structured_Programming_in_C"),
    ("em2", "Engineering Mathematics II", 1, 2, "Mathematics/Engineering_Mathematics_2"),
    ("ec", "Engineering Chemistry", 1, 2, "Applied_Sciences/Engineering_Chemistry"),
    ("eg", "Engineering Graphics", 1, 2, "Mechanical_Engineering/Engineering_Graphics"),
    ("oop", "Object-Oriented Programming (Java)", 1, 2, "Computer_Science/Object_Oriented_Programming_Java"),
    ("cem", "Engineering Mechanics", 1, 2, "Mechanical_Engineering/Engineering_Mechanics"),
    ("uhv", "Universal Human Values", 1, 2, "Humanities_and_Management/Universal_Human_Values"),

    # --- Year 2 ---
    ("ds", "Data Structures & Algorithms", 2, 3, "Computer_Science/Data_Structures_and_Algorithms"),
    ("dbms", "Database Management Systems", 2, 3, "Computer_Science/Database_Management_Systems"),
    ("dld", "Digital Logic Design", 2, 3, "Electrical_and_Electronics/Digital_Logic_Design"),
    ("dm", "Discrete Mathematics", 2, 3, "Mathematics/Discrete_Mathematics"),
    ("em3", "Engineering Mathematics III", 2, 3, "Mathematics/Engineering_Mathematics_3"),
    ("la", "Linear Algebra & Optimization", 2, 3, "Mathematics/Linear_Algebra_and_Optimization"),
    ("edc", "Electronic Devices & Circuits", 2, 3, "Electrical_and_Electronics/Electronic_Devices_and_Circuits"),
    ("signals", "Signals & Systems", 2, 3, "Electrical_and_Electronics/Signals_and_Systems"),
    ("som", "Strength of Materials", 2, 3, "Mechanical_Engineering/Strength_of_Materials"),
    ("fluid", "Fluid Mechanics", 2, 3, "Mechanical_Engineering/Fluid_Mechanics"),
    ("os", "Operating Systems", 2, 4, "Computer_Science/Operating_Systems"),
    ("coa", "Computer Organization & Architecture", 2, 4, "Computer_Science/Computer_Organization_and_Architecture"),
    ("ai", "Artificial Intelligence", 2, 4, "Computer_Science/Artificial_Intelligence_and_Machine_Learning/Artificial_Intelligence"),
    ("se", "Software Engineering", 2, 4, "Computer_Science/Software_Engineering"),
    ("psi", "Probability & Statistics", 2, 4, "Mathematics/Probability_and_Statistics"),
    ("em4", "Engineering Mathematics IV", 2, 4, "Mathematics/Engineering_Mathematics_4"),
    ("dsp", "Digital Signal Processing", 2, 4, "Electrical_and_Electronics/Digital_Signal_Processing"),
    ("mp", "Microprocessors & Microcontrollers", 2, 4, "Electrical_and_Electronics/Microprocessors_and_Microcontrollers"),
    ("tom", "Theory of Machines", 2, 4, "Mechanical_Engineering/Theory_of_Machines"),
    ("mfg", "Manufacturing Processes", 2, 4, "Mechanical_Engineering/Manufacturing_Processes"),
    ("finance", "Personal Financial Management", 2, 4, "Humanities_and_Management/Personal_Financial_Management"),

    # --- Year 3 ---
    ("adsa", "Advanced Data Structures & Algorithms", 3, 5, "Computer_Science/Advanced_Data_Structures_and_Algorithms"),
    ("cn", "Computer Networks", 3, 5, "Computer_Science/Computer_Networks"),
    ("ipcv", "Image Processing & Computer Vision", 3, 5, "Computer_Science/Artificial_Intelligence_and_Machine_Learning/Image_Processing_and_Computer_Vision"),
    ("ml", "Machine Learning", 3, 5, "Computer_Science/Artificial_Intelligence_and_Machine_Learning/Machine_Learning"),
    ("nlp", "Natural Language Processing", 3, 5, "Computer_Science/Artificial_Intelligence_and_Machine_Learning/Natural_Language_Processing"),
    ("comm", "Communication Engineering", 3, 5, "Electrical_and_Electronics/Communication_Engineering"),
    ("embedded", "Embedded Systems", 3, 5, "Electrical_and_Electronics/Embedded_Systems"),
    ("ht", "Heat Transfer", 3, 5, "Mechanical_Engineering/Heat_Transfer"),
    ("mis", "Management Information Systems", 3, 5, "Humanities_and_Management/Management_Information_Systems"),
    ("dl", "Deep Learning", 3, 6, "Computer_Science/Artificial_Intelligence_and_Machine_Learning/Deep_Learning"),
    ("llm", "Large Language Models", 3, 6, "Computer_Science/Artificial_Intelligence_and_Machine_Learning/Large_Language_Models"),
    ("mlops", "DevOps & MLOps", 3, 6, "Computer_Science/Artificial_Intelligence_and_Machine_Learning/DevOps_and_MLOps"),
    ("asd", "Advanced System Design", 3, 6, None),
    ("aeai", "Agentic & Explainable AI", 3, 6, None),
    ("dwm", "Data Warehousing & Mining", 3, 6, "Computer_Science/Data_Warehousing_and_Mining"),
    ("tcs", "Theory of Computer Science", 3, 6, "Computer_Science/Theory_of_Computer_Science"),
    ("or_res", "Operations Research", 3, 6, "Mathematics/Operations_Research"),
    ("vlsi", "VLSI Design", 3, 6, "Electrical_and_Electronics/VLSI_Design"),
    ("cad_cam", "CAD / CAM / CIM", 3, 6, "Mechanical_Engineering/CAD_CAM_CIM"),
    ("pm", "Project Management", 3, 6, "Humanities_and_Management/Project_Management"),

    # --- Year 4 ---
    ("cc", "Cloud Computing", 4, 7, "Computer_Science/Cloud_Computing"),
    ("cs", "Cyber Security & Privacy Laws", 4, 7, "Computer_Science/Cyber_Security_and_Privacy_Laws"),
    ("hpc", "High Performance Computing", 4, 7, "Computer_Science/High_Performance_Computing"),
    ("bda", "Big Data Analytics", 4, 7, "Computer_Science/Big_Data_Analytics"),
    ("iot", "Internet of Things", 4, 7, "Computer_Science/Internet_of_Things"),
    ("robotics", "Robotics & Automation", 4, 7, "Mechanical_Engineering/Robotics_and_Automation"),
    ("ipr", "Research Methodology & IPR", 4, 7, "Humanities_and_Management/Research_Methodology_and_IPR"),
    ("rl", "Reinforcement Learning", 4, 8, None),
    ("bct", "Blockchain Technology", 4, 8, "Computer_Science/Blockchain_Technology"),
    ("ir", "Information Retrieval", 4, 8, None),
    ("arvr", "Augmented & Virtual Reality", 4, 8, "Computer_Science/Artificial_Intelligence_and_Machine_Learning/Augmented_and_Virtual_Reality"),
    ("hmi", "Human Machine Interaction", 4, 8, "Computer_Science/Human_Machine_Interaction"),
    ("cg", "Computer Graphics", 4, 8, "Computer_Science/Computer_Graphics"),
    ("web_dev", "Web Development", 4, 8, "Computer_Science/Web_Development"),
    ("lscm", "Logistics & Supply Chain Management", 4, 8, "Humanities_and_Management/Logistics_and_Supply_Chain_Management"),

    # --- General Fallback ---
    ("general", "General Engineering & Computing", 1, 1, None),
]

SUBJECT_METADATA: Dict[str, Tuple[int, int]] = {
    slug: (yr, sem) for slug, _, yr, sem, _ in CANONICAL_SUBJECTS
}

FOLDER_TO_SLUG: Dict[str, str] = {
    rel.rsplit("/", 1)[-1].lower(): slug
    for slug, _, _, _, rel in CANONICAL_SUBJECTS
    if rel
}

SLUG_TO_REL_PATH: Dict[str, str] = {
    slug: rel
    for slug, _, _, _, rel in CANONICAL_SUBJECTS
    if rel
}

SLUG_TO_FOLDER: Dict[str, str] = {v: k for k, v in FOLDER_TO_SLUG.items()}

ALL_SUBJECT_SLUGS: Tuple[str, ...] = tuple(slug for slug, _, _, _, _ in CANONICAL_SUBJECTS)
