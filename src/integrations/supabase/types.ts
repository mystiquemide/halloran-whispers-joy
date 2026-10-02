export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      blocked_windows: {
        Row: {
          end_time: string
          id: string
          label: string
          start_time: string
          weekday: number
        }
        Insert: {
          end_time: string
          id?: string
          label: string
          start_time: string
          weekday: number
        }
        Update: {
          end_time?: string
          id?: string
          label?: string
          start_time?: string
          weekday?: number
        }
        Relationships: []
      }
      bookings: {
        Row: {
          confirmation_email_sent_at: string | null
          confirmed_at: string | null
          email_reminder_sent_at: string | null
          end_at: string
          id: string
          job_minutes: number
          late_notice_minutes: number | null
          part_eta: string | null
          parts_status: Database["public"]["Enums"]["parts_status"]
          request_id: string
          start_at: string
          whatsapp_reminder_sent_at: string | null
        }
        Insert: {
          confirmation_email_sent_at?: string | null
          confirmed_at?: string | null
          email_reminder_sent_at?: string | null
          end_at: string
          id?: string
          job_minutes: number
          late_notice_minutes?: number | null
          part_eta?: string | null
          parts_status?: Database["public"]["Enums"]["parts_status"]
          request_id: string
          start_at: string
          whatsapp_reminder_sent_at?: string | null
        }
        Update: {
          confirmation_email_sent_at?: string | null
          confirmed_at?: string | null
          email_reminder_sent_at?: string | null
          end_at?: string
          id?: string
          job_minutes?: number
          late_notice_minutes?: number | null
          part_eta?: string | null
          parts_status?: Database["public"]["Enums"]["parts_status"]
          request_id?: string
          start_at?: string
          whatsapp_reminder_sent_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bookings_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: true
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
        ]
      }
      cron_tokens: {
        Row: {
          name: string
          token: string
        }
        Insert: {
          name: string
          token: string
        }
        Update: {
          name?: string
          token?: string
        }
        Relationships: []
      }
      job_reads: {
        Row: {
          appliance: string | null
          brand: string | null
          confidence: Database["public"]["Enums"]["read_confidence"] | null
          corrections: Json
          created_at: string
          error_code: string | null
          evidence: Json | null
          fault: string | null
          id: string
          job_minutes: number | null
          model_number: string | null
          model_used: string | null
          parts: Json | null
          plate_readable: boolean | null
          raw: Json | null
          request_id: string
          transcript: string | null
        }
        Insert: {
          appliance?: string | null
          brand?: string | null
          confidence?: Database["public"]["Enums"]["read_confidence"] | null
          corrections?: Json
          created_at?: string
          error_code?: string | null
          evidence?: Json | null
          fault?: string | null
          id?: string
          job_minutes?: number | null
          model_number?: string | null
          model_used?: string | null
          parts?: Json | null
          plate_readable?: boolean | null
          raw?: Json | null
          request_id: string
          transcript?: string | null
        }
        Update: {
          appliance?: string | null
          brand?: string | null
          confidence?: Database["public"]["Enums"]["read_confidence"] | null
          corrections?: Json
          created_at?: string
          error_code?: string | null
          evidence?: Json | null
          fault?: string | null
          id?: string
          job_minutes?: number | null
          model_number?: string | null
          model_used?: string | null
          parts?: Json | null
          plate_readable?: boolean | null
          raw?: Json | null
          request_id?: string
          transcript?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "job_reads_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
        ]
      }
      north_areas: {
        Row: {
          postcode_district: string
        }
        Insert: {
          postcode_district: string
        }
        Update: {
          postcode_district?: string
        }
        Relationships: []
      }
      owner_emails: {
        Row: {
          email: string
        }
        Insert: {
          email: string
        }
        Update: {
          email?: string
        }
        Relationships: []
      }
      prices: {
        Row: {
          appliance: string
          from_price: number
          id: string
        }
        Insert: {
          appliance: string
          from_price: number
          id?: string
        }
        Update: {
          appliance?: string
          from_price?: number
          id?: string
        }
        Relationships: []
      }
      rate_limits: {
        Row: {
          count: number
          key: string
          window_start: string
        }
        Insert: {
          count?: number
          key: string
          window_start: string
        }
        Update: {
          count?: number
          key?: string
          window_start?: string
        }
        Relationships: []
      }
      requests: {
        Row: {
          access_notes: string | null
          appliance_hint: string | null
          created_at: string
          customer_name: string | null
          declined_reason: string | null
          email: string | null
          id: string
          lat: number | null
          lng: number | null
          mobile: string | null
          plate_path: string | null
          postcode: string | null
          postcode_unverified: boolean
          public_token: string
          read_runs: number
          requested_end: string | null
          requested_start: string | null
          status: Database["public"]["Enums"]["request_status"]
          typed_description: string | null
          video_path: string | null
          voice_path: string | null
        }
        Insert: {
          access_notes?: string | null
          appliance_hint?: string | null
          created_at?: string
          customer_name?: string | null
          declined_reason?: string | null
          email?: string | null
          id?: string
          lat?: number | null
          lng?: number | null
          mobile?: string | null
          plate_path?: string | null
          postcode?: string | null
          postcode_unverified?: boolean
          public_token?: string
          read_runs?: number
          requested_end?: string | null
          requested_start?: string | null
          status?: Database["public"]["Enums"]["request_status"]
          typed_description?: string | null
          video_path?: string | null
          voice_path?: string | null
        }
        Update: {
          access_notes?: string | null
          appliance_hint?: string | null
          created_at?: string
          customer_name?: string | null
          declined_reason?: string | null
          email?: string | null
          id?: string
          lat?: number | null
          lng?: number | null
          mobile?: string | null
          plate_path?: string | null
          postcode?: string | null
          postcode_unverified?: boolean
          public_token?: string
          read_runs?: number
          requested_end?: string | null
          requested_start?: string | null
          status?: Database["public"]["Enums"]["request_status"]
          typed_description?: string | null
          video_path?: string | null
          voice_path?: string | null
        }
        Relationships: []
      }
      sam_view_actions: {
        Row: {
          action: string
          created_at: string
          id: string
          request_id: string
        }
        Insert: {
          action: string
          created_at?: string
          id?: string
          request_id: string
        }
        Update: {
          action?: string
          created_at?: string
          id?: string
          request_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sam_view_actions_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
        ]
      }
      settings: {
        Row: {
          base_lat: number | null
          base_lng: number | null
          base_postcode: string
          business_name: string
          coverage_km: number
          diagnostic_price: number
          id: number
          north_cutoff_time: string
          owner_first_name: string
          phone: string | null
          supplier_lead_days: number
          whatsapp_number: string | null
        }
        Insert: {
          base_lat?: number | null
          base_lng?: number | null
          base_postcode: string
          business_name: string
          coverage_km?: number
          diagnostic_price?: number
          id?: number
          north_cutoff_time?: string
          owner_first_name?: string
          phone?: string | null
          supplier_lead_days?: number
          whatsapp_number?: string | null
        }
        Update: {
          base_lat?: number | null
          base_lng?: number | null
          base_postcode?: string
          business_name?: string
          coverage_km?: number
          diagnostic_price?: number
          id?: number
          north_cutoff_time?: string
          owner_first_name?: string
          phone?: string | null
          supplier_lead_days?: number
          whatsapp_number?: string | null
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      van_stock: {
        Row: {
          fits_appliance: string
          fits_brand: string | null
          id: string
          part_name: string
          part_number: string | null
          qty: number
        }
        Insert: {
          fits_appliance: string
          fits_brand?: string | null
          id?: string
          part_name: string
          part_number?: string | null
          qty?: number
        }
        Update: {
          fits_appliance?: string
          fits_brand?: string | null
          id?: string
          part_name?: string
          part_number?: string | null
          qty?: number
        }
        Relationships: []
      }
      working_hours: {
        Row: {
          end_time: string | null
          is_working: boolean
          start_time: string | null
          weekday: number
        }
        Insert: {
          end_time?: string | null
          is_working?: boolean
          start_time?: string | null
          weekday: number
        }
        Update: {
          end_time?: string | null
          is_working?: boolean
          start_time?: string | null
          weekday?: number
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      hit_rate_limit: {
        Args: { p_key: string; p_max: number; p_window_seconds: number }
        Returns: boolean
      }
      is_owner: { Args: never; Returns: boolean }
      request_slot: {
        Args: { p_end: string; p_request_id: string; p_start: string }
        Returns: string
      }
    }
    Enums: {
      app_role: "owner"
      parts_status: "on_van" | "order_needed"
      read_confidence: "high" | "low"
      request_status:
        | "draft"
        | "reading"
        | "read"
        | "read_failed"
        | "requested"
        | "approved"
        | "declined"
        | "cancelled"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["owner"],
      parts_status: ["on_van", "order_needed"],
      read_confidence: ["high", "low"],
      request_status: [
        "draft",
        "reading",
        "read",
        "read_failed",
        "requested",
        "approved",
        "declined",
        "cancelled",
      ],
    },
  },
} as const
