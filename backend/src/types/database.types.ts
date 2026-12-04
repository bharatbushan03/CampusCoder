export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  public: {
    Tables: {
      colleges: {
        Row: {
          id: string;
          name: string;
          code: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          code?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          code?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      clubs: {
        Row: {
          id: string;
          name: string;
          slug: string;
          description: string | null;
          category: string | null;
          college: string | null;
          logo_url: string | null;
          banner_url: string | null;
          is_active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          slug: string;
          description?: string | null;
          category?: string | null;
          college?: string | null;
          logo_url?: string | null;
          banner_url?: string | null;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          slug?: string;
          description?: string | null;
          category?: string | null;
          college?: string | null;
          logo_url?: string | null;
          banner_url?: string | null;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          id: string;
          full_name: string | null;
          email: string | null;
          role: 'student' | 'admin' | 'organizer';
          college: string | null;
          branch: string | null;
          year: string | null;
          avatar_url: string | null;
          club_id: string | null;
          created_at: string;
        };
        Insert: {
          id: string;
          full_name?: string | null;
          email?: string | null;
          role?: 'student' | 'admin' | 'organizer';
          college?: string | null;
          branch?: string | null;
          year?: string | null;
          avatar_url?: string | null;
          club_id?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          full_name?: string | null;
          email?: string | null;
          role?: 'student' | 'admin' | 'organizer';
          college?: string | null;
          branch?: string | null;
          year?: string | null;
          avatar_url?: string | null;
          club_id?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      events: {
        Row: {
          id: string;
          title: string;
          slug: string;
          short_description: string | null;
          full_description: string | null;
          event_type: 'workshop' | 'coding_session' | 'orientation' | 'challenge' | 'webinar';
          mode: 'online' | 'offline' | 'hybrid';
          date: string;
          start_time: string;
          end_time: string;
          meeting_link: string | null;
          registration_deadline: string | null;
          banner_url: string | null;
          status: 'draft' | 'published' | 'completed' | 'cancelled';
          meeting_link_sent_at: string | null;
          summary: string | null;
          recording_url: string | null;
          photos: string[] | null;
          videos: string[] | null;
          photos_zip_url: string | null;
          club_id: string | null;
          college: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          title: string;
          slug: string;
          short_description?: string | null;
          full_description?: string | null;
          event_type?: 'workshop' | 'coding_session' | 'orientation' | 'challenge' | 'webinar';
          mode?: 'online' | 'offline' | 'hybrid';
          date: string;
          start_time: string;
          end_time: string;
          meeting_link?: string | null;
          registration_deadline?: string | null;
          banner_url?: string | null;
          status?: 'draft' | 'published' | 'completed' | 'cancelled';
          meeting_link_sent_at?: string | null;
          summary?: string | null;
          recording_url?: string | null;
          photos?: string[] | null;
          videos?: string[] | null;
          photos_zip_url?: string | null;
          club_id?: string | null;
          college?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          title?: string;
          slug?: string;
          short_description?: string | null;
          full_description?: string | null;
          event_type?: 'workshop' | 'coding_session' | 'orientation' | 'challenge' | 'webinar';
          mode?: 'online' | 'offline' | 'hybrid';
          date?: string;
          start_time?: string;
          end_time?: string;
          meeting_link?: string | null;
          registration_deadline?: string | null;
          banner_url?: string | null;
          status?: 'draft' | 'published' | 'completed' | 'cancelled';
          meeting_link_sent_at?: string | null;
          summary?: string | null;
          recording_url?: string | null;
          photos?: string[] | null;
          videos?: string[] | null;
          photos_zip_url?: string | null;
          club_id?: string | null;
          college?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      resources: {
        Row: {
          id: string;
          title: string;
          description: string | null;
          link: string;
          category: string;
          college: string | null;
          event_id: string | null;
          is_active: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          title: string;
          description?: string | null;
          link: string;
          category: string;
          college?: string | null;
          event_id?: string | null;
          is_active?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          title?: string;
          description?: string | null;
          link?: string;
          category?: string;
          college?: string | null;
          event_id?: string | null;
          is_active?: boolean;
          created_at?: string;
        };
        Relationships: [];
      };
      competitions: {
        Row: {
          id: string;
          title: string;
          subtitle: string | null;
          platform: string;
          platform_url: string;
          type: string;
          difficulty: string;
          prize_pool: string | null;
          team_size: string | null;
          mode: string;
          status: string;
          start_date: string | null;
          deadline_date: string;
          target_date: string;
          concluded_date: string | null;
          description: string | null;
          tags: string[];
          banner_gradient: string | null;
          perks: string[];
          eligibility: string | null;
          timeline: any;
          prep_kit: any;
          checklist: string[];
          featured: boolean;
          college: string | null;
          is_active: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          title: string;
          subtitle?: string | null;
          platform: string;
          platform_url: string;
          type?: string;
          difficulty?: string;
          prize_pool?: string | null;
          team_size?: string | null;
          mode?: string;
          status?: string;
          start_date?: string | null;
          deadline_date: string;
          target_date: string;
          concluded_date?: string | null;
          description?: string | null;
          tags?: string[];
          banner_gradient?: string | null;
          perks?: string[];
          eligibility?: string | null;
          timeline?: any;
          prep_kit?: any;
          checklist?: string[];
          featured?: boolean;
          college?: string | null;
          is_active?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          title?: string;
          subtitle?: string | null;
          platform?: string;
          platform_url?: string;
          type?: string;
          difficulty?: string;
          prize_pool?: string | null;
          team_size?: string | null;
          mode?: string;
          status?: string;
          start_date?: string | null;
          deadline_date?: string;
          target_date?: string;
          concluded_date?: string | null;
          description?: string | null;
          tags?: string[];
          banner_gradient?: string | null;
          perks?: string[];
          eligibility?: string | null;
          timeline?: any;
          prep_kit?: any;
          checklist?: string[];
          featured?: boolean;
          college?: string | null;
          is_active?: boolean;
          created_at?: string;
        };
        Relationships: [];
      };
      note_folders: {
        Row: {
          id: string;
          subject_code: string;
          name: string;
          parent_id: string | null;
          color: string | null;
          college: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          subject_code: string;
          name: string;
          parent_id?: string | null;
          color?: string | null;
          college?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          subject_code?: string;
          name?: string;
          parent_id?: string | null;
          color?: string | null;
          college?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      notes: {
        Row: {
          id: string;
          title: string;
          code: string;
          subject: string | null;
          year: string;
          semester: string;
          branch: string | null;
          description: string | null;
          pdf_url: string;
          file_size: string | null;
          page_count: number | null;
          author: string | null;
          tags: string[];
          topics: any;
          highlights: string[];
          folder_id: string | null;
          folder_name: string | null;
          college: string | null;
          is_active: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          title: string;
          code: string;
          subject?: string | null;
          year?: string;
          semester?: string;
          branch?: string | null;
          description?: string | null;
          pdf_url: string;
          file_size?: string | null;
          page_count?: number | null;
          author?: string | null;
          tags?: string[];
          topics?: any;
          highlights?: string[];
          folder_id?: string | null;
          folder_name?: string | null;
          college?: string | null;
          is_active?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          title?: string;
          code?: string;
          subject?: string | null;
          year?: string;
          semester?: string;
          branch?: string | null;
          description?: string | null;
          pdf_url?: string;
          file_size?: string | null;
          page_count?: number | null;
          author?: string | null;
          tags?: string[];
          topics?: any;
          highlights?: string[];
          folder_id?: string | null;
          folder_name?: string | null;
          college?: string | null;
          is_active?: boolean;
          created_at?: string;
        };
        Relationships: [];
      };
      event_owners: {
        Row: {
          id: string;
          event_id: string;
          name: string;
          role: string | null;
          email: string | null;
          bio: string | null;
          profile_image_url: string | null;
        };
        Insert: {
          id?: string;
          event_id: string;
          name: string;
          role?: string | null;
          email?: string | null;
          bio?: string | null;
          profile_image_url?: string | null;
        };
        Update: {
          id?: string;
          event_id?: string;
          name?: string;
          role?: string | null;
          email?: string | null;
          bio?: string | null;
          profile_image_url?: string | null;
        };
        Relationships: [];
      };
      registrations: {
        Row: {
          id: string;
          event_id: string;
          full_name: string;
          email: string;
          phone: string | null;
          college: string | null;
          branch: string | null;
          year: string | null;
          coding_level: string | null;
          preferred_language: string | null;
          reason_to_join: string | null;
          registered_at: string;
          attendance_status: 'registered' | 'attended' | 'absent';
        };
        Insert: {
          id?: string;
          event_id: string;
          full_name: string;
          email: string;
          phone?: string | null;
          college?: string | null;
          branch?: string | null;
          year?: string | null;
          coding_level?: string | null;
          preferred_language?: string | null;
          reason_to_join?: string | null;
          registered_at?: string;
          attendance_status?: 'registered' | 'attended' | 'absent';
        };
        Update: {
          id?: string;
          event_id?: string;
          full_name?: string;
          email?: string;
          phone?: string | null;
          college?: string | null;
          branch?: string | null;
          year?: string | null;
          coding_level?: string | null;
          preferred_language?: string | null;
          reason_to_join?: string | null;
          registered_at?: string;
          attendance_status?: 'registered' | 'attended' | 'absent';
        };
        Relationships: [];
      };
      certificate_templates: {
        Row: {
          id: string;
          event_id: string | null;
          hackathon_id: string | null;
          storage_path: string;
          name_x: number;
          name_y: number;
          name_font_size_percent: number;
          name_color: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          event_id?: string | null;
          hackathon_id?: string | null;
          storage_path: string;
          name_x?: number;
          name_y?: number;
          name_font_size_percent?: number;
          name_color?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          event_id?: string | null;
          hackathon_id?: string | null;
          storage_path?: string;
          name_x?: number;
          name_y?: number;
          name_font_size_percent?: number;
          name_color?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      participant_certificates: {
        Row: {
          id: string;
          event_id: string | null;
          registration_id: string | null;
          hackathon_id: string | null;
          team_member_id: string | null;
          recipient_email: string;
          recipient_name: string;
          storage_path: string;
          email_status: 'queued' | 'sent' | 'failed';
          email_sent_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          event_id?: string | null;
          registration_id?: string | null;
          hackathon_id?: string | null;
          team_member_id?: string | null;
          recipient_email: string;
          recipient_name: string;
          storage_path: string;
          email_status?: 'queued' | 'sent' | 'failed';
          email_sent_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          event_id?: string | null;
          registration_id?: string | null;
          hackathon_id?: string | null;
          team_member_id?: string | null;
          recipient_email?: string;
          recipient_name?: string;
          storage_path?: string;
          email_status?: 'queued' | 'sent' | 'failed';
          email_sent_at?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      community_links: {
        Row: {
          id: string;
          platform: string;
          url: string;
          is_active: boolean;
        };
        Insert: {
          id?: string;
          platform: string;
          url: string;
          is_active?: boolean;
        };
        Update: {
          id?: string;
          platform?: string;
          url?: string;
          is_active?: boolean;
        };
        Relationships: [];
      };
      announcements: {
        Row: {
          id: string;
          title: string;
          message: string;
          event_id: string | null;
          is_active: boolean;
          publish_date: string;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          title: string;
          message: string;
          event_id?: string | null;
          is_active?: boolean;
          publish_date?: string;
          created_by?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          title?: string;
          message?: string;
          event_id?: string | null;
          is_active?: boolean;
          publish_date?: string;
          created_by?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      rate_limits: {
        Row: {
          key: string;
          last_attempt: string;
        };
        Insert: {
          key: string;
          last_attempt?: string;
        };
        Update: {
          key?: string;
          last_attempt?: string;
        };
        Relationships: [];
      };
      showcase_projects: {
        Row: {
          id: string;
          title: string;
          tagline: string;
          description: string;
          tech_stack: string[];
          category: string;
          github_url: string | null;
          live_url: string | null;
          demo_video_url: string | null;
          author_id: string | null;
          author_name: string;
          author_email: string | null;
          author_college: string | null;
          author_branch: string | null;
          author_year: string | null;
          stars: number;
          featured: boolean;
          status: 'pending' | 'approved' | 'rejected';
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          title: string;
          tagline: string;
          description: string;
          tech_stack?: string[];
          category?: string;
          github_url?: string | null;
          live_url?: string | null;
          demo_video_url?: string | null;
          author_id?: string | null;
          author_name: string;
          author_email?: string | null;
          author_college?: string | null;
          author_branch?: string | null;
          author_year?: string | null;
          stars?: number;
          featured?: boolean;
          status?: 'pending' | 'approved' | 'rejected';
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          title?: string;
          tagline?: string;
          description?: string;
          tech_stack?: string[];
          category?: string;
          github_url?: string | null;
          live_url?: string | null;
          demo_video_url?: string | null;
          author_id?: string | null;
          author_name?: string;
          author_email?: string | null;
          author_college?: string | null;
          author_branch?: string | null;
          author_year?: string | null;
          stars?: number;
          featured?: boolean;
          status?: 'pending' | 'approved' | 'rejected';
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      hackathons: {
        Row: {
          id: string;
          title: string;
          slug: string;
          short_description: string | null;
          full_description: string | null;
          college: string;
          club_id: string | null;
          mode: 'online' | 'offline' | 'hybrid';
          min_team_size: number;
          max_team_size: number;
          registration_opens_at: string | null;
          registration_deadline: string | null;
          starts_at: string;
          ends_at: string;
          ps_release_at: string | null;
          banner_url: string | null;
          venue: string | null;
          prize_pool: string | null;
          rules: string | null;
          status: 'draft' | 'published' | 'closed' | 'completed' | 'cancelled';
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          title: string;
          slug: string;
          short_description?: string | null;
          full_description?: string | null;
          college?: string;
          club_id?: string | null;
          mode?: 'online' | 'offline' | 'hybrid';
          min_team_size?: number;
          max_team_size?: number;
          registration_opens_at?: string | null;
          registration_deadline?: string | null;
          starts_at: string;
          ends_at: string;
          ps_release_at?: string | null;
          banner_url?: string | null;
          venue?: string | null;
          prize_pool?: string | null;
          rules?: string | null;
          status?: 'draft' | 'published' | 'closed' | 'completed' | 'cancelled';
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          title?: string;
          slug?: string;
          short_description?: string | null;
          full_description?: string | null;
          college?: string;
          club_id?: string | null;
          mode?: 'online' | 'offline' | 'hybrid';
          min_team_size?: number;
          max_team_size?: number;
          registration_opens_at?: string | null;
          registration_deadline?: string | null;
          starts_at?: string;
          ends_at?: string;
          ps_release_at?: string | null;
          banner_url?: string | null;
          venue?: string | null;
          prize_pool?: string | null;
          rules?: string | null;
          status?: 'draft' | 'published' | 'closed' | 'completed' | 'cancelled';
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      hackathon_problem_statements: {
        Row: {
          id: string;
          hackathon_id: string;
          title: string;
          description: string | null;
          file_url: string | null;
          track: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          hackathon_id: string;
          title: string;
          description?: string | null;
          file_url?: string | null;
          track?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          hackathon_id?: string;
          title?: string;
          description?: string | null;
          file_url?: string | null;
          track?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      hackathon_teams: {
        Row: {
          id: string;
          hackathon_id: string;
          name: string;
          team_size: number;
          leader_id: string;
          status: 'registered' | 'withdrawn';
          created_at: string;
        };
        Insert: {
          id?: string;
          hackathon_id: string;
          name: string;
          team_size: number;
          leader_id: string;
          status?: 'registered' | 'withdrawn';
          created_at?: string;
        };
        Update: {
          id?: string;
          hackathon_id?: string;
          name?: string;
          team_size?: number;
          leader_id?: string;
          status?: 'registered' | 'withdrawn';
          created_at?: string;
        };
        Relationships: [];
      };
      hackathon_team_members: {
        Row: {
          id: string;
          team_id: string;
          hackathon_id: string;
          user_id: string;
          email: string;
          full_name: string;
          college: string;
          role: 'leader' | 'member';
          attendance_status: 'registered' | 'attended' | 'absent';
          joined_at: string;
        };
        Insert: {
          id?: string;
          team_id: string;
          hackathon_id: string;
          user_id: string;
          email: string;
          full_name: string;
          college: string;
          role?: 'leader' | 'member';
          attendance_status?: 'registered' | 'attended' | 'absent';
          joined_at?: string;
        };
        Update: {
          id?: string;
          team_id?: string;
          hackathon_id?: string;
          user_id?: string;
          email?: string;
          full_name?: string;
          college?: string;
          role?: 'leader' | 'member';
          attendance_status?: 'registered' | 'attended' | 'absent';
          joined_at?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
