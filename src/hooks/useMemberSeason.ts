import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';

export interface MemberSeason {
  id: string;
  label: string;
  start_date: string;
  end_date: string;
  weeks: number;
  status: string;
}

export interface SeasonEnrolment {
  id: string;
  season_id: string;
  member_user_id: string;
  slots: number;
  joined_at: string;
}

export function useMemberSeason() {
  const { user } = useAuth();

  const seasonQuery = useQuery({
    queryKey: ['active-season'],
    queryFn: async (): Promise<MemberSeason | null> => {
      const { data, error } = await (supabase as any)
        .from('seasons')
        .select('id, label, start_date, end_date, weeks, status')
        .eq('status', 'active')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data ?? null;
    },
  });

  const season = seasonQuery.data ?? null;

  const enrolmentQuery = useQuery({
    queryKey: ['my-enrolment', season?.id, user?.id],
    queryFn: async (): Promise<SeasonEnrolment | null> => {
      if (!user?.id || !season?.id) return null;
      const { data, error } = await (supabase as any)
        .from('season_enrolments')
        .select('id, season_id, member_user_id, slots, joined_at')
        .eq('season_id', season.id)
        .eq('member_user_id', user.id)
        .maybeSingle();
      if (error) throw error;
      return data ?? null;
    },
    enabled: !!user?.id && !!season?.id,
  });

  return {
    activeSeason: season,
    enrolment: enrolmentQuery.data ?? null,
    isLoading: seasonQuery.isLoading || (!!season && enrolmentQuery.isLoading),
    error: seasonQuery.error || enrolmentQuery.error,
  };
}
